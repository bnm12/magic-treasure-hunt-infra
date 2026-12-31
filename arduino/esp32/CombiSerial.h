#ifndef COMBI_SERIAL_H
#define COMBI_SERIAL_H

#include <Arduino.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <freertos/stream_buffer.h>
#if defined(SOC_USB_SERIAL_JTAG_SUPPORTED)
#include <hal/usb_serial_jtag_ll.h>
#endif

#include <atomic>
#include <string.h>

#include "LineBuffer.h"
#include "SpotFeedback.h"

// Mirrors line-buffered output to USB Serial and BLE Nordic UART notify, and
// feeds USB Serial and BLE RX through independent LineBuffers so simultaneous
// traffic across channels cannot corrupt each other.
class CombiSerialClass : public Print {
 public:
  static constexpr const char* kServiceUuid =
      "6E400001-B5A3-F393-E0A9-E50E24DCCA9E";
  static constexpr const char* kCharUuidRx =
      "6E400002-B5A3-F393-E0A9-E50E24DCCA9E";
  static constexpr const char* kCharUuidTx =
      "6E400003-B5A3-F393-E0A9-E50E24DCCA9E";

  void begin(unsigned long baud) {
    ensureBleRxStream();
    // ESP32-C3 USB-CDC defaults to a 256-byte RX ring buffer, which drops the
    // trailing newline of overlong bursts (>256 bytes). 1024 bytes keeps
    // overlong lines intact through their terminator so LineBuffer recovers.
    Serial.setRxBufferSize(kSerialRxBufferSize);
    Serial.begin(baud);
    serialTxCapacity_ = Serial.availableForWrite();
  }

  void initBLE(const char* deviceName = "NFC Config") {
    ensureBleRxStream();
    BLEDevice::init(deviceName);
    server_ = BLEDevice::createServer();

    static ServerCallbacks serverCallbacks(*this);
    server_->setCallbacks(&serverCallbacks);

    BLEService* service = server_->createService(kServiceUuid);

    // NimBLE (ESP32-C3 core 3.3.7) automatically creates the 0x2902 CCCD
    // descriptor for PROPERTY_NOTIFY; BLE2902 is deprecated and a no-op.
    txCharacteristic_ = service->createCharacteristic(
        kCharUuidTx, BLECharacteristic::PROPERTY_NOTIFY);

    BLECharacteristic* rxCharacteristic = service->createCharacteristic(
        kCharUuidRx, BLECharacteristic::PROPERTY_WRITE);
    static RxCallbacks rxCallbacks(*this);
    rxCharacteristic->setCallbacks(&rxCallbacks);

    service->start();

    advertising_ = server_->getAdvertising();
    advertising_->addServiceUUID(kServiceUuid);
    advertising_->setScanResponse(true);
  }

  void ensureBleRxStream() {
    if (bleRxStream_ == nullptr) {
      bleRxStream_ = xStreamBufferCreateStatic(
          kBleRxCapacity, 1, bleRxStorage_, &bleRxStruct_);
    }
  }

  size_t write(uint8_t byte) override { return write(&byte, 1); }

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

    size_t serialBudget = kPollByteBudget;
    while (serialBudget > 0 && Serial.available() > 0) {
      size_t count = 0;
      while (count < sizeof(chunk) && serialBudget > 0 &&
             Serial.available() > 0) {
        const int byte = Serial.read();
        if (byte < 0) break;
        chunk[count++] = static_cast<char>(byte);
        --serialBudget;
      }
      feedChunk(serialLineBuffer_, chunk, count, onLine, onOverflow);
    }

    if (bleRxStream_ != nullptr) {
      size_t bleBudget = kPollByteBudget;
      while (bleBudget > 0) {
        const size_t toRead =
            bleBudget < sizeof(chunk) ? bleBudget : sizeof(chunk);
        const size_t count =
            xStreamBufferReceive(bleRxStream_, chunk, toRead, 0);
        if (count == 0) break;
        bleBudget -= count;
        feedChunk(bleLineBuffer_, chunk, count, onLine, onOverflow);
      }
    }

    if (bleRxOverflow_.exchange(false, std::memory_order_acq_rel)) {
      if (bleLineBuffer_.markOverflow()) {
        onOverflow();
      }
    }
  }

  void tickBLE(uint8_t buttonPin, SpotFeedback& feedback) {
    if (bleConnectPending_.exchange(false, std::memory_order_acq_rel)) {
      isAdvertising_ = false;
      println("Client connected");
      notifyBleState(BleState::kConnected, feedback);
    }
    if (bleDisconnectPending_.exchange(false, std::memory_order_acq_rel)) {
      println("Client disconnected");
      notifyBleState(BleState::kIdle, feedback);
    }

    const bool connected = deviceConnected_.load(std::memory_order_acquire);
    if (digitalRead(buttonPin) == LOW && !connected) {
      if (!isAdvertising_ && advertising_ != nullptr) {
        println("BLE advertising started");
        advertising_->start();
        isAdvertising_ = true;
        notifyBleState(BleState::kAdvertising, feedback);
      }
    } else if (!connected && isAdvertising_) {
      if (advertising_ != nullptr) advertising_->stop();
      isAdvertising_ = false;
      println("BLE advertising stopped");
      notifyBleState(BleState::kIdle, feedback);
    }
  }

  void printHexByte(uint8_t value) {
    if (value < 0x10) print("0");
    print(static_cast<unsigned long>(value), HEX);
  }

  void printUid(const uint8_t* uid, uint8_t uidLength) {
    for (uint8_t i = 0; i < uidLength; ++i) {
      printHexByte(uid[i]);
      if (i + 1 < uidLength) print(":");
    }
  }

 private:
  static constexpr size_t kSerialRxBufferSize = 1024;
  static constexpr size_t kPollByteBudget = 2048;
  static constexpr size_t kBleRxCapacity = 256;
  static constexpr size_t kTxLineCapacity = 256;
  static constexpr size_t kDefaultBleChunk = 20;

  // Callbacks run on the NimBLE task, so they only record state for loop().
  class ServerCallbacks : public BLEServerCallbacks {
   public:
    explicit ServerCallbacks(CombiSerialClass& owner) : owner_(owner) {}
    void onConnect(BLEServer* /*server*/) override {
      owner_.deviceConnected_.store(true, std::memory_order_release);
      owner_.bleConnectPending_.store(true, std::memory_order_release);
    }
    void onDisconnect(BLEServer* /*server*/) override {
      owner_.deviceConnected_.store(false, std::memory_order_release);
      owner_.bleDisconnectPending_.store(true, std::memory_order_release);
    }

   private:
    CombiSerialClass& owner_;
  };

  class RxCallbacks : public BLECharacteristicCallbacks {
   public:
    explicit RxCallbacks(CombiSerialClass& owner) : owner_(owner) {}
    void onWrite(BLECharacteristic* characteristic) override {
      const uint8_t* data = characteristic->getData();
      const size_t len = characteristic->getLength();
      if (data != nullptr && len > 0) {
        owner_.injectBLE(data, len);
      }
    }

   private:
    CombiSerialClass& owner_;
  };

  void notifyBleState(BleState next, SpotFeedback& feedback) {
    if (bleState_ == next) return;
    bleState_ = next;
    feedback.onBleStateChanged(next);
  }

  size_t bleChunkSize() const {
    if (server_ != nullptr && server_->getConnectedCount() > 0) {
      const uint16_t mtu = server_->getPeerMTU(server_->getConnId());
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
    if (Serial) {
      Serial.flush();
      // Work around an arduino-esp32 HWCDC::flush() race where a lost
      // SERIAL_IN_EMPTY edge leaves bytes stranded in tx_ring_buf until the
      // next write. Only kick the FIFO when bytes remain queued.
      for (uint8_t retry = 0; retry < 3 && serialTxCapacity_ > 0 &&
                              Serial.availableForWrite() < serialTxCapacity_;
           ++retry) {
#if defined(SOC_USB_SERIAL_JTAG_SUPPORTED)
        usb_serial_jtag_ll_ena_intr_mask(USB_SERIAL_JTAG_INTR_SERIAL_IN_EMPTY);
        usb_serial_jtag_ll_txfifo_flush();
#endif
        Serial.flush();
      }
    }
    if (deviceConnected_.load(std::memory_order_acquire) &&
        txCharacteristic_ != nullptr) {
      const size_t chunkLimit = bleChunkSize();
      for (size_t i = 0; i < txLen_; i += chunkLimit) {
        const size_t chunkLen =
            (txLen_ - i < chunkLimit) ? (txLen_ - i) : chunkLimit;
        txCharacteristic_->setValue(
            reinterpret_cast<const uint8_t*>(txLine_ + i), chunkLen);
        txCharacteristic_->notify();
        if (i + chunkLen < txLen_) {
          delay(10);
        }
      }
    }
    txLen_ = 0;
  }

  template <typename OnLine, typename OnOverflow>
  void feedChunk(LineBuffer& lineBuffer, const char* chunk, size_t count,
                 OnLine& onLine, OnOverflow& onOverflow) {
    size_t consumed = 0;
    while (consumed < count) {
      const LineBuffer::Status status =
          lineBuffer.feed(chunk, count, &consumed);
      if (status == LineBuffer::Status::kLine) {
        onLine(lineBuffer.line(), lineBuffer.lineLength());
      } else if (status == LineBuffer::Status::kTooLong) {
        onOverflow();
      }
    }
  }

  BLEServer* server_ = nullptr;
  BLECharacteristic* txCharacteristic_ = nullptr;
  BLEAdvertising* advertising_ = nullptr;
  std::atomic<bool> deviceConnected_{false};
  std::atomic<bool> bleConnectPending_{false};
  std::atomic<bool> bleDisconnectPending_{false};
  bool isAdvertising_ = false;
  BleState bleState_ = BleState::kIdle;

  char txLine_[kTxLineCapacity] = {0};
  size_t txLen_ = 0;
  int serialTxCapacity_ = 0;

  uint8_t bleRxStorage_[kBleRxCapacity] = {0};
  StaticStreamBuffer_t bleRxStruct_{};
  StreamBufferHandle_t bleRxStream_ = nullptr;
  std::atomic<bool> bleRxOverflow_{false};
  LineBuffer serialLineBuffer_;
  LineBuffer bleLineBuffer_;
};

#endif
