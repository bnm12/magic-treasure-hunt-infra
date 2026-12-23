#include <Wire.h>

#include "CombiSerial.h"
#include "Pn532Reader.h"
#include "SpotCommandHandler.h"
#include "SpotConfig.h"
#include "SpotEepromStore.h"
#include "SpotFeedback.h"
#include "SpotWriter.h"
#include "StatusLedFeedback.h"
#ifdef HUNT_TEST_RIG
#include "TestRig.h"
#endif

// ─── LOLIN C3 Mini Pinout ───────────────────────────────────────────────────
// GPIO8  -> PN532 SDA
// GPIO10 -> PN532 SCL
// GPIO9  -> Boot button (hold to enable BLE advertising)
// GPIO7  -> Onboard LED (mono LED on C3 Mini v1.0.0; WS2812 RGB on v2.1.0)
// 3V3    -> PN532 VCC
// GND    -> PN532 GND

constexpr uint8_t kI2cSdaPin = 8;
constexpr uint8_t kI2cSclPin = 10;
constexpr uint8_t kButtonPin = 9;
constexpr uint8_t kLedPin = 7;
constexpr uint8_t kLedOn = HIGH;
constexpr uint8_t kLedOff = LOW;

constexpr uint16_t kPn532BootDelayMs = 2000;
constexpr uint16_t kPollIntervalMs = 20;
constexpr uint16_t kReadDebounceMs = 450;
constexpr uint32_t kRetryIntervalMs = 2000;
constexpr uint32_t kHealthCheckIntervalMs = 5000;

// ─── Core Subsystems ────────────────────────────────────────────────────────

CombiSerialClass CombiSerial;
SpotConfig spotConfig;
SpotEepromStore eepromStore;
Pn532Reader nfcReader(Wire, kI2cSdaPin, kI2cSclPin);
SpotWriter spotWriter;
StatusLedFeedback statusLed(kLedPin, kLedOn, kLedOff);
SpotFeedbackMux feedback;

uint8_t lastUid[10] = {0};
uint8_t lastUidLength = 0;
uint32_t lastSeenAt = 0;
uint32_t lastRetryAt = 0;
uint32_t lastHealthyAt = 0;
uint32_t lastPollAt = 0;

// ─── Test Rig Bridge (excluded from normal event builds) ────────────────────

#ifdef HUNT_TEST_RIG
class TestRigReader : public TestRigBoard {
 public:
  void setField(bool on) override { nfcReader.setField(on); }
  bool readerReady() override { return nfcReader.checkHealth(); }
  uint32_t countReads(uint32_t attempts) override {
    uint32_t good = 0;
    for (uint32_t i = 0; i < attempts; ++i) {
      uint8_t uid[10];
      uint8_t uidLength = 0;
      uint8_t pages[16];
      if (nfcReader.pollTarget(uid, &uidLength, 150) &&
          nfcReader.read(4, pages)) {
        ++good;
      }
      yield();
    }
    return good;
  }
  bool writePages(const uint8_t expectedUid[7], uint8_t firstPage,
                  const uint8_t* data, size_t length) override {
    if (!nfcReader.isReady()) return false;
    setField(true);
    delay(6);
    uint8_t uid[10];
    uint8_t uidLength = 0;
    if (!nfcReader.pollTarget(uid, &uidLength, 250) || uidLength != 7 ||
        memcmp(uid, expectedUid, 7) != 0) {
      return false;
    }
    uint8_t cc[16];
    if (!nfcReader.read(3, cc) || cc[0] != 0xE1) return false;
    const uint16_t capacity = static_cast<uint16_t>(cc[2]) * 8;
    if (capacity == 0 || capacity > 888) return false;
    const uint16_t endPage = 4 + capacity / 4;
    if (firstPage < 4 || firstPage + (length / 4) > endPage) return false;
    for (size_t offset = 0; offset < length; offset += 4) {
      if (!nfcReader.write(static_cast<uint8_t>(firstPage + offset / 4),
                           data + offset)) {
        return false;
      }
    }
    return true;
  }
  void forgetConfig() override { spotConfig.forgetInMemory(); }
  void restart() override {
    Serial.flush();
    ESP.restart();
  }
  void say(const char* line) override { CombiSerial.println(line); }
};

TestRigReader testRigReader;
TestRig testRig(nfcReader, testRigReader);
TagPages& wandPages = testRig;
#else
TagPages& wandPages = nfcReader;
#endif

// ─── Serial / BLE Command Host ──────────────────────────────────────────────

class BoxCommandHost : public SpotCommandHost {
 public:
  bool persistConfig(bool changed) override {
    return eepromStore.save(spotConfig, changed);
  }
  void onConfigSaved(uint16_t year, uint8_t spotId) override {
    feedback.onConfigSaved(year, spotId);
  }
  void say(const char* line) override { CombiSerial.println(line); }
#ifdef HUNT_TEST_RIG
  bool handleExtraCommand(const char* cmd, size_t len) override {
    return testRig.handleCommand(cmd, len);
  }
#endif
};

BoxCommandHost commandHost;
SpotCommandHandler commandHandler(spotConfig, commandHost);

// ─── UID Debounce & Logging Helpers ─────────────────────────────────────────

bool sameUid(const uint8_t* uid, uint8_t uidLength) {
  return uidLength == lastUidLength && memcmp(uid, lastUid, uidLength) == 0;
}

void rememberUid(const uint8_t* uid, uint8_t uidLength) {
  const uint8_t copyLen =
      uidLength < sizeof(lastUid) ? uidLength : sizeof(lastUid);
  memcpy(lastUid, uid, copyLen);
  lastUidLength = copyLen;
  lastSeenAt = millis();
}

void logPn532Init() {
  if (nfcReader.busRecovered()) {
    CombiSerial.println("I2C bus recovered.");
  }
  const uint32_t ver = nfcReader.firmwareVersion();
  CombiSerial.print("PN532 FW: PN5");
  CombiSerial.print(static_cast<unsigned long>((ver >> 24) & 0xFF), HEX);
  CombiSerial.print(" v");
  CombiSerial.print(static_cast<unsigned long>((ver >> 16) & 0xFF), DEC);
  CombiSerial.print(".");
  CombiSerial.println(static_cast<unsigned long>((ver >> 8) & 0xFF), DEC);

  if (!nfcReader.rfFieldEnabled()) {
    CombiSerial.println("WARNING: Failed to enable RF field.");
  }
  if (nfcReader.rfGainBoosted()) {
    CombiSerial.print("RX gain boosted: 0x");
    CombiSerial.printHexByte(nfcReader.rfCfgBefore());
    CombiSerial.print(" -> 0x");
    CombiSerial.printHexByte(nfcReader.rfCfgAfter());
    CombiSerial.println();
  } else {
    CombiSerial.println("WARNING: Failed to boost RX gain.");
  }
  CombiSerial.println("Ready. Present NTAG216 tag.");
}

bool tryInitReader() {
#ifdef HUNT_TEST_RIG
  if (!nfcReader.init(true)) return false;
  // Until its first scan, a PN532 with its field off can still load the helper.
  uint8_t uid[10];
  uint8_t uidLength = 0;
  nfcReader.pollTarget(uid, &uidLength, 50);
  nfcReader.setField(testRig.wandPresent());
#else
  if (!nfcReader.init(true)) return false;
#endif
  logPn532Init();
  lastHealthyAt = millis();
  feedback.onReady(spotConfig.isConfigured());
  return true;
}

// ─── Spot Outcome Reporting & Feedback Dispatch ─────────────────────────────

void reportOutcome(SpotOutcome outcome) {
  switch (outcome) {
    case SpotOutcome::kCollected:
      CombiSerial.print("SUCCESS: spot ");
      CombiSerial.print(spotConfig.spotId());
      CombiSerial.print(" written to year ");
      CombiSerial.println(spotConfig.huntYear());
      break;
    case SpotOutcome::kAlreadyCollected:
      CombiSerial.print("ALREADY COLLECTED: spot ");
      CombiSerial.print(spotConfig.spotId());
      CombiSerial.print(" year ");
      CombiSerial.println(spotConfig.huntYear());
      break;
    case SpotOutcome::kTryAgain:
      CombiSerial.println("TRY AGAIN: hold the wand still until it is done.");
      break;
    case SpotOutcome::kNotSetUp:
      CombiSerial.println(
          "NOT SET UP: initialize this wand first. Nothing was written.");
      break;
    case SpotOutcome::kNoRoom:
      CombiSerial.println(
          "NO ROOM: the wand is full. Shorten Record 1. Nothing was written.");
      break;
  }
  feedback.onOutcome(outcome);
}

void logTagUid(const uint8_t* uid, uint8_t uidLength) {
  CombiSerial.print("Tag UID(");
  CombiSerial.print(uidLength);
  CombiSerial.print("): ");
  CombiSerial.printUid(uid, uidLength);
  CombiSerial.println();
}

void handleTag(const uint8_t* uid, uint8_t uidLength) {
  const uint32_t now = millis();
  if (sameUid(uid, uidLength) && (now - lastSeenAt) < kReadDebounceMs) {
    lastSeenAt = now;  // A wand held in place is handled once.
    return;
  }

  if (uidLength == 7 && spotConfig.isConfigured()) {
    // Run the NFC transaction before printing/flushing USB serial so logging
    // never adds latency before the wand can be lifted.
    feedback.onWandDetected();
    const SpotOutcome outcome = spotWriter.collect(
        wandPages, uid, uidLength, spotConfig.huntYear(), spotConfig.spotId());
    logTagUid(uid, uidLength);
    reportOutcome(outcome);
    if (outcome == SpotOutcome::kTryAgain) return;
    rememberUid(uid, uidLength);
    return;
  }

  logTagUid(uid, uidLength);
  if (uidLength != 7) {
    CombiSerial.println(
        "Not NTAG21x/Ultralight (UID != 7 bytes), skipping write.");
    feedback.onUnsupportedTag();
  } else {
    CombiSerial.println(
        "NOT CONFIGURED: set the hunt year and spot ID first. Nothing was written.");
    feedback.onUnconfiguredTap();
  }
  rememberUid(uid, uidLength);
}

// ─── Setup & Loop ───────────────────────────────────────────────────────────

void setup() {
  CombiSerial.begin(115200);
  delay(200);

  pinMode(kButtonPin, INPUT_PULLUP);

  // Register audio/visual feedback sinks here (e.g. RGB LED, piezo buzzer).
  statusLed.begin();
  feedback.add(&statusLed);
  feedback.onBoot();

  CombiSerial.initBLE("NFC Config");

  if (eepromStore.load(spotConfig)) {
    CombiSerial.println("Config loaded from EEPROM.");
  } else {
    CombiSerial.println("No saved configuration.");
  }

  CombiSerial.println();
  CombiSerial.println("PN532 spot writer (C3 Mini, I2C + BLE)");
#ifdef HUNT_TEST_RIG
  CombiSerial.println("TEST BUILD - DO NOT USE AT AN EVENT");
#endif
  CombiSerial.print("Interface: I2C SDA=");
  CombiSerial.print(kI2cSdaPin);
  CombiSerial.print(" SCL=");
  CombiSerial.println(kI2cSclPin);
  CombiSerial.print("Configured spotId=");
  CombiSerial.print(spotConfig.spotId());
  CombiSerial.print(" huntYear=");
  CombiSerial.println(spotConfig.huntYear());
  CombiSerial.println("Hold button 9 to enable BLE");

  CombiSerial.print("Settling ");
  CombiSerial.print(kPn532BootDelayMs);
  CombiSerial.println(" ms...");
  delay(kPn532BootDelayMs);

  if (!tryInitReader()) {
    CombiSerial.println("PN532 not detected. Will retry every 2 s.");
    lastRetryAt = millis();
    feedback.onReaderFault();
  }
}

void loop() {
  const uint32_t now = millis();
  CombiSerial.tickBLE(kButtonPin, feedback);
  CombiSerial.pollLines(
      [](const char* line, size_t len) { commandHandler.handleLine(line, len); },
      []() { CombiSerial.println("ERROR: line too long"); });
  feedback.tick(now);

  if (!nfcReader.isReady()) {
    if (now - lastRetryAt >= kRetryIntervalMs) {
      lastRetryAt = now;
      if (!tryInitReader()) {
        CombiSerial.println("PN532 still not detected, retrying...");
      }
    }
    delay(10);
    return;
  }

#ifdef HUNT_TEST_RIG
  if (!testRig.wandPresent()) {
    delay(1);
    return;
  }
#else
  if (now - lastPollAt < kPollIntervalMs) {
    delay(2);
    return;
  }
  lastPollAt = now;
#endif

  uint8_t uid[10];  // The library copies whatever length the tag reports.
  uint8_t uidLength = 0;
  if (nfcReader.pollTarget(uid, &uidLength)) {
    lastHealthyAt = millis();
    handleTag(uid, uidLength);
  } else if (millis() - lastHealthyAt >= kHealthCheckIntervalMs) {
    if (nfcReader.checkHealth()) {
      lastHealthyAt = millis();
    } else {
      CombiSerial.println("PN532 lost. Will retry every 2 s.");
      lastRetryAt = millis();
      feedback.onReaderFault();
    }
  }
}
