#ifndef HUNT_SHARED_H
#define HUNT_SHARED_H

#include <Arduino.h>
#include <EEPROM.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <freertos/stream_buffer.h>
#include <atomic>
#include <string.h>

#include "LineBuffer.h"

// ─── BLE Nordic UART Service ────────────────────────────────────────────────

#define SERVICE_UUID  "6E400001-B5A3-F393-E0A9-E50E24DCCA9E"
#define CHAR_UUID_RX  "6E400002-B5A3-F393-E0A9-E50E24DCCA9E"
#define CHAR_UUID_TX  "6E400003-B5A3-F393-E0A9-E50E24DCCA9E"

// ─── Shared Constants ───────────────────────────────────────────────────────

constexpr uint16_t kPollIntervalMs   = 60;
constexpr uint16_t kReadDebounceMs   = 450;

class CombiSerialClass;
extern CombiSerialClass CombiSerial;

BLEServer           *pServer           = nullptr;
BLECharacteristic   *pTxCharacteristic = nullptr;
BLEAdvertising      *pAdvertising      = nullptr;
std::atomic<bool>    deviceConnected{false};
std::atomic<bool>    bleConnectPending{false};
std::atomic<bool>    bleDisconnectPending{false};
bool                 advertising       = false;

// ─── CombiSerial ────────────────────────────────────────────────────────────

// Mirrors line-buffered output to USB Serial and BLE notify, and safely hands
// BLE RX bytes from the NimBLE task to loop() via a static FreeRTOS stream
// buffer. Output methods must only be called from setup()/loop().
class CombiSerialClass : public Print {
public:
  void begin(unsigned long baud) {
    ensureBleRxStream();
    Serial.begin(baud);
  }

  void ensureBleRxStream() {
    if (bleRxStream_ == nullptr) {
      bleRxStream_ = xStreamBufferCreateStatic(
          kBleRxCapacity, 1, bleRxStorage_, &bleRxStruct_);
    }
  }

  // ── Output (Print) ────────────────────────────────────────────────────────
  size_t write(uint8_t byte) override {
    return write(&byte, 1);
  }

  size_t write(const uint8_t* buffer, size_t size) override {
    if (buffer == nullptr || size == 0) return 0;
    for (size_t i = 0; i < size; ++i) {
      if (txLen_ >= sizeof(txLine_)) {
        flushTx();
      }
      const char c = static_cast<char>(buffer[i]);
      txLine_[txLen_++] = c;
      if (c == '\n') {
        flushTx();
      }
    }
    return size;
  }

  // ── Input ─────────────────────────────────────────────────────────────────
  // Called from the NimBLE GATT write callback task; non-blocking, no heap use.
  void injectBLE(const uint8_t* data, size_t len) {
    if (bleRxStream_ == nullptr || data == nullptr || len == 0) return;
    const size_t sent = xStreamBufferSend(bleRxStream_, data, len, 0);
    if (sent < len) {
      bleRxOverflow_.store(true, std::memory_order_release);
    }
  }

  template <typename OnLine, typename OnOverflow>
  void pollLines(OnLine onLine, OnOverflow onOverflow) {
    char chunk[64];

    size_t serialBudget = 512;
    while (serialBudget > 0 && Serial.available() > 0) {
      size_t count = 0;
      while (count < sizeof(chunk) && serialBudget > 0 && Serial.available() > 0) {
        const int byte = Serial.read();
        if (byte < 0) break;
        chunk[count++] = static_cast<char>(byte);
        --serialBudget;
      }
      feedChunk(chunk, count, onLine, onOverflow);
    }

    if (bleRxStream_ != nullptr) {
      size_t bleBudget = 512;
      while (bleBudget > 0) {
        const size_t toRead =
            bleBudget < sizeof(chunk) ? bleBudget : sizeof(chunk);
        const size_t count = xStreamBufferReceive(bleRxStream_, chunk, toRead, 0);
        if (count == 0) break;
        bleBudget -= count;
        feedChunk(chunk, count, onLine, onOverflow);
      }
    }

    if (bleRxOverflow_.exchange(false, std::memory_order_acq_rel)) {
      if (lineBuffer_.markOverflow()) {
        onOverflow();
      }
    }
  }

private:
  static constexpr size_t kBleRxCapacity = 256;
  static constexpr size_t kTxLineCapacity = 256;
  static constexpr size_t kDefaultBleChunk = 20;

  char txLine_[kTxLineCapacity] = {0};
  size_t txLen_ = 0;

  uint8_t bleRxStorage_[kBleRxCapacity] = {0};
  StaticStreamBuffer_t bleRxStruct_{};
  StreamBufferHandle_t bleRxStream_ = nullptr;
  std::atomic<bool> bleRxOverflow_{false};
  LineBuffer lineBuffer_;

  size_t bleChunkSize() const {
    if (pServer != nullptr && pServer->getConnectedCount() > 0) {
      const uint16_t mtu = pServer->getPeerMTU(pServer->getConnId());
      if (mtu > 23) {
        const size_t payload = static_cast<size_t>(mtu - 3);
        return payload < kTxLineCapacity ? payload : kTxLineCapacity;
      }
    }
    return kDefaultBleChunk;
  }

  void flushTx() {
    if (txLen_ == 0) return;
    Serial.write(reinterpret_cast<const uint8_t*>(txLine_), txLen_);
    if (deviceConnected.load(std::memory_order_acquire) &&
        pTxCharacteristic != nullptr) {
      const size_t chunkLimit = bleChunkSize();
      for (size_t i = 0; i < txLen_; i += chunkLimit) {
        const size_t chunkLen =
            (txLen_ - i < chunkLimit) ? (txLen_ - i) : chunkLimit;
        pTxCharacteristic->setValue(
            reinterpret_cast<const uint8_t*>(txLine_ + i), chunkLen);
        pTxCharacteristic->notify();
        if (i + chunkLen < txLen_) {
          delay(10);
        }
      }
    }
    txLen_ = 0;
  }

  template <typename OnLine, typename OnOverflow>
  void feedChunk(const char* chunk, size_t count,
                 OnLine& onLine, OnOverflow& onOverflow) {
    size_t consumed = 0;
    while (consumed < count) {
      const LineBuffer::Status status =
          lineBuffer_.feed(chunk, count, &consumed);
      if (status == LineBuffer::Status::kLine) {
        onLine(lineBuffer_.line(), lineBuffer_.lineLength());
      } else if (status == LineBuffer::Status::kTooLong) {
        onOverflow();
      }
    }
  }
};

CombiSerialClass CombiSerial;

// ─── BLE Callbacks ──────────────────────────────────────────────────────────

// Callbacks run on the NimBLE task, so they only record state for loop().
class ServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer* /*pServer*/) override {
    deviceConnected.store(true, std::memory_order_release);
    bleConnectPending.store(true, std::memory_order_release);
  }
  void onDisconnect(BLEServer* /*pServer*/) override {
    deviceConnected.store(false, std::memory_order_release);
    bleDisconnectPending.store(true, std::memory_order_release);
  }
};

class RxCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* pCharacteristic) override {
    const uint8_t* data = pCharacteristic->getData();
    const size_t len = pCharacteristic->getLength();
    if (data != nullptr && len > 0) {
      CombiSerial.injectBLE(data, len);
    }
  }
};

// ─── BLE Init ───────────────────────────────────────────────────────────────

void initBLE() {
  CombiSerial.ensureBleRxStream();
  BLEDevice::init("NFC Config");
  pServer = BLEDevice::createServer();

  static ServerCallbacks serverCallbacks;
  pServer->setCallbacks(&serverCallbacks);

  BLEService* pService = pServer->createService(SERVICE_UUID);

  // NimBLE (ESP32-C3 core 3.3.7) automatically creates the 0x2902 CCCD
  // descriptor for PROPERTY_NOTIFY; BLE2902 is deprecated and a no-op.
  pTxCharacteristic = pService->createCharacteristic(
    CHAR_UUID_TX, BLECharacteristic::PROPERTY_NOTIFY
  );

  BLECharacteristic* pRxCharacteristic = pService->createCharacteristic(
    CHAR_UUID_RX, BLECharacteristic::PROPERTY_WRITE
  );
  static RxCallbacks rxCallbacks;
  pRxCharacteristic->setCallbacks(&rxCallbacks);

  pService->start();

  pAdvertising = pServer->getAdvertising();
  pAdvertising->addServiceUUID(SERVICE_UUID);
  pAdvertising->setScanResponse(true);
}

// ─── EEPROM / Config ────────────────────────────────────────────────────────

#define EEPROM_SIZE 512
#define EEPROM_MAGIC 0x42
#define ADDR_SPOT_ID 0
#define ADDR_HUNT_YEAR 1
#define ADDR_MAGIC 3

// Zero means not configured. An unconfigured box must never write to a wand.
uint8_t  spotId          = 0;
uint16_t huntYear        = 0;
bool     configPersisted = false;

bool isConfigured() {
  return spotId >= 1 && spotId <= 64 && huntYear >= 2000 && huntYear <= 2100;
}

void printConfig() {
  CombiSerial.print("CONFIG:");
  CombiSerial.print(spotId);
  CombiSerial.print(",");
  CombiSerial.println(huntYear);
}

void saveConfig(bool changed) {
  if (!changed && configPersisted) {
    printConfig();
    CombiSerial.println("OK: Config saved to EEPROM.");
    return;
  }

  EEPROM.write(ADDR_SPOT_ID, spotId);
  EEPROM.write(ADDR_HUNT_YEAR,     (uint8_t)(huntYear >> 8));
  EEPROM.write(ADDR_HUNT_YEAR + 1, (uint8_t)(huntYear & 0xFF));
  EEPROM.write(ADDR_MAGIC, EEPROM_MAGIC);
  if (EEPROM.commit()) {
    configPersisted = true;
    printConfig();
    CombiSerial.println("OK: Config saved to EEPROM.");
  } else {
    CombiSerial.println("ERROR: EEPROM commit failed.");
  }
}

void loadConfig() {
  EEPROM.begin(EEPROM_SIZE);
  if (EEPROM.read(ADDR_MAGIC) == EEPROM_MAGIC) {
    spotId   = EEPROM.read(ADDR_SPOT_ID);
    huntYear = (uint16_t)(EEPROM.read(ADDR_HUNT_YEAR) << 8) | EEPROM.read(ADDR_HUNT_YEAR + 1);
    configPersisted = true;
    CombiSerial.println("Config loaded from EEPROM.");
  } else {
    configPersisted = false;
    CombiSerial.println("No saved configuration.");
  }
}

// ─── UID Helpers ────────────────────────────────────────────────────────────

uint8_t  lastUid[10]   = {0};
uint8_t  lastUidLength = 0;
uint32_t lastSeenAt    = 0;

void printHexByte(uint8_t value) {
  if (value < 0x10) CombiSerial.print("0");
  CombiSerial.print((unsigned long)value, HEX);
}

void printUid(const uint8_t* uid, uint8_t uidLength) {
  for (uint8_t i = 0; i < uidLength; i++) {
    printHexByte(uid[i]);
    if (i + 1 < uidLength) CombiSerial.print(":");
  }
}

bool sameUid(const uint8_t* uid, uint8_t uidLength) {
  if (uidLength != lastUidLength) return false;
  for (uint8_t i = 0; i < uidLength; i++) {
    if (uid[i] != lastUid[i]) return false;
  }
  return true;
}

void rememberUid(const uint8_t* uid, uint8_t uidLength) {
  for (uint8_t i = 0; i < uidLength && i < sizeof(lastUid); i++) {
    lastUid[i] = uid[i];
  }
  lastUidLength = uidLength;
  lastSeenAt = millis();
}

// ─── Serial Command Handler ──────────────────────────────────────────────────

#ifdef HUNT_TEST_RIG
bool handleTestCommand(const char* line, size_t length);
#endif

void processSerialCommand(const char* raw, size_t rawLen) {
  size_t start = 0;
  while (start < rawLen && (raw[start] == ' ' || raw[start] == '\t')) {
    ++start;
  }
  size_t end = rawLen;
  while (end > start && (raw[end - 1] == ' ' || raw[end - 1] == '\t')) {
    --end;
  }
  const size_t len = end - start;
  if (len == 0) return;

  const char* cmd = raw + start;

#ifdef HUNT_TEST_RIG
  if (handleTestCommand(cmd, len)) return;
#endif

  if (len == 9 && memcmp(cmd, "getConfig", 9) == 0) {
    printConfig();
    return;
  }

  if (len >= 8 && memcmp(cmd, "setSpot:", 8) == 0) {
    uint32_t val = 0;
    if (parseStrictUint(cmd + 8, len - 8, 1, 64, &val)) {
      const uint8_t nextSpot = static_cast<uint8_t>(val);
      const bool changed = (spotId != nextSpot);
      spotId = nextSpot;
      CombiSerial.print("OK: spotId = ");
      CombiSerial.println(spotId);
      saveConfig(changed);
    } else {
      CombiSerial.println("ERROR: spot must be 1-64");
    }
    return;
  }

  if (len >= 8 && memcmp(cmd, "setYear:", 8) == 0) {
    uint32_t val = 0;
    if (parseStrictUint(cmd + 8, len - 8, 2000, 2100, &val)) {
      const uint16_t nextYear = static_cast<uint16_t>(val);
      const bool changed = (huntYear != nextYear);
      huntYear = nextYear;
      CombiSerial.print("OK: huntYear = ");
      CombiSerial.println(huntYear);
      saveConfig(changed);
    } else {
      CombiSerial.println("ERROR: year must be 2000-2100");
    }
    return;
  }

  CombiSerial.println("Commands:");
  CombiSerial.println("  'getConfig'");
  CombiSerial.println("  'setSpot: X' (1-64)");
  CombiSerial.println("  'setYear: YYYY' (2000-2100)");
}

void handleSerialInput() {
  CombiSerial.pollLines(
      [](const char* line, size_t len) { processSerialCommand(line, len); },
      []() { CombiSerial.println("ERROR: line too long"); });
}

// ─── BLE Button Tick (call from loop) ───────────────────────────────────────

void tickBLE(uint8_t buttonPin) {
  if (bleConnectPending.exchange(false, std::memory_order_acq_rel)) {
    advertising = false;
    CombiSerial.println("Client connected");
  }
  if (bleDisconnectPending.exchange(false, std::memory_order_acq_rel)) {
    CombiSerial.println("Client disconnected");
  }

  const bool connected = deviceConnected.load(std::memory_order_acquire);
  if (digitalRead(buttonPin) == LOW && !connected) {
    if (!advertising) {
      CombiSerial.println("BLE advertising started");
      pAdvertising->start();
      advertising = true;
    }
  } else if (!connected && advertising) {
    pAdvertising->stop();
    advertising = false;
    CombiSerial.println("BLE advertising stopped");
  }
}

#endif
