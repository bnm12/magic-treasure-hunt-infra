// Kept from initial ESP32-C3 bring-up; removing it is unverified on hardware.
#pragma GCC optimize("O0")

#include <Wire.h>
#include <PN532_I2C.h>
#include <PN532.h>
#include "HuntShared.h"
#include "SpotWriter.h"
#ifdef HUNT_TEST_RIG
#include "TestRig.h"
#endif

// ─── C3 Mini Pinout ─────────────────────────────────────────────────────────
// GPIO8  -> SDA
// GPIO10 -> SCL
// GPIO9  -> Boot button (used to enable BLE advertising)
// GPIO7  -> Onboard LED (mono LED on C3 Mini v1.0.0; WS2812 RGB on v2.1.0)
// 3V3    -> VCC
// GND    -> GND

constexpr uint8_t kI2cSdaPin          = 8;
constexpr uint8_t kI2cSclPin          = 10;
constexpr uint8_t kButtonPin          = 9;
constexpr uint8_t kLedPin             = 7;
constexpr uint8_t kLedOn              = HIGH;
constexpr uint8_t kLedOff             = LOW;
constexpr uint8_t kPn532I2cAddress    = 0x24;

constexpr uint16_t kPn532BootDelayMs       = 2000;
constexpr uint16_t kRetryIntervalMs        = 2000;
constexpr uint32_t kHealthCheckIntervalMs  = 5000;
constexpr uint8_t  kPassiveActivationRetries = 0x20;
constexpr uint16_t kCiuRfCfgRegister       = 0x6316;

PN532_I2C pn532I2c(Wire);
PN532     pn532(pn532I2c);

uint32_t lastRetryAt   = 0;
uint32_t lastHealthyAt = 0;
bool     initialized   = false;

// ─── PN532 Helpers ──────────────────────────────────────────────────────────

// Talks to the tag through the PN532 transport directly. The library's
// mifareultralight_* helpers refuse to read past page 63, discard 12 of the 16
// bytes each READ returns, and report refused writes as successful.
class Pn532TagPages : public TagPages {
 public:
  bool read(uint8_t firstPage, uint8_t out[16]) override {
    const uint8_t command[] = {kInDataExchange, kTagNumber, kTagRead, firstPage};
    uint8_t response[17];
    if (!exchange(command, sizeof(command), response, sizeof(response))) return false;
    memcpy(out, response + 1, 16);
    return true;
  }

  bool write(uint8_t page, const uint8_t data[4]) override {
    const uint8_t command[] = {kInDataExchange, kTagNumber, kTagWrite, page,
                               data[0], data[1], data[2], data[3]};
    uint8_t response[1];
    return exchange(command, sizeof(command), response, sizeof(response));
  }

 private:
  static constexpr uint8_t kInDataExchange = 0x40;
  static constexpr uint8_t kTagNumber = 1;  // readPassiveTargetID selects one tag
  static constexpr uint8_t kTagRead = 0x30;
  static constexpr uint8_t kTagWrite = 0xA2;

  bool exchange(const uint8_t* command, uint8_t commandLength,
                uint8_t* response, uint8_t responseLength) {
    if (pn532I2c.writeCommand(command, commandLength) != 0) return false;
    const int16_t received = pn532I2c.readResponse(response, responseLength, 1000);
    return received == responseLength && (response[0] & 0x3F) == 0;
  }
};

Pn532TagPages tagPages;
SpotWriter    spotWriter;

#ifdef HUNT_TEST_RIG
class TestRigReader : public TestRigBoard {
 public:
  void setField(bool on) override { pn532.setRFField(0x00, on ? 0x01 : 0x00); }
  bool readerReady() override { return initialized; }
  uint32_t countReads(uint32_t attempts) override {
    uint32_t good = 0;
    for (uint32_t i = 0; i < attempts; ++i) {
      uint8_t uid[10];
      uint8_t uidLength = 0;
      uint8_t pages[16];
      if (pn532.readPassiveTargetID(PN532_MIFARE_ISO14443A, uid, &uidLength) &&
          tagPages.read(4, pages)) {
        ++good;
      }
    }
    return good;
  }
  void forgetConfig() override {  // Until the next restart.
    spotId = 0;
    huntYear = 0;
  }
  void restart() override {
    Serial.flush();
    ESP.restart();
  }
  void say(const char* line) override { CombiSerial.println(line); }
};

TestRigReader testRigReader;
TestRig       testRig(tagPages, testRigReader);
TagPages&     wandPages = testRig;

bool handleTestCommand(const char* line, size_t length) {
  return testRig.handleCommand(line, length);
}
#else
TagPages&     wandPages = tagPages;
#endif

bool unstickI2cBusIfNeeded() {
  pinMode(kI2cSdaPin, INPUT_PULLUP);
  pinMode(kI2cSclPin, INPUT_PULLUP);
  delayMicroseconds(10);
  if (digitalRead(kI2cSdaPin)) return false;

  CombiSerial.println("SDA held low - clocking SCL to release stuck slave...");
  pinMode(kI2cSclPin, OUTPUT);
  for (uint8_t i = 0; i < 9; i++) {
    digitalWrite(kI2cSclPin, LOW);
    delayMicroseconds(10);
    digitalWrite(kI2cSclPin, HIGH);
    delayMicroseconds(10);
    if (digitalRead(kI2cSdaPin)) break;
  }

  pinMode(kI2cSdaPin, OUTPUT);
  digitalWrite(kI2cSdaPin, LOW);
  delayMicroseconds(10);
  digitalWrite(kI2cSdaPin, HIGH);
  delayMicroseconds(10);

  pinMode(kI2cSdaPin, INPUT_PULLUP);
  pinMode(kI2cSclPin, INPUT_PULLUP);
  delayMicroseconds(10);
  return true;
}

void drainPn532IfReady() {
  for (uint8_t attempt = 0; attempt < 5; attempt++) {
    Wire.requestFrom(kPn532I2cAddress, (uint8_t)1);
    if (!Wire.available()) break;
    uint8_t status = Wire.read();
    if (!(status & 0x01)) break;

    CombiSerial.println("PN532 has buffered response - draining...");
    Wire.requestFrom(kPn532I2cAddress, (uint8_t)32);
    while (Wire.available()) Wire.read();
    delay(50);
  }
}

void configurePn532(uint32_t versionData) {
  CombiSerial.print("PN532 FW: PN5");
  CombiSerial.print((unsigned long)((versionData >> 24) & 0xFF), HEX);
  CombiSerial.print(" v");
  CombiSerial.print((unsigned long)((versionData >> 16) & 0xFF), DEC);
  CombiSerial.print(".");
  CombiSerial.println((unsigned long)((versionData >> 8) & 0xFF), DEC);

  pn532.setPassiveActivationRetries(kPassiveActivationRetries);
  pn532.SAMConfig();

  if (pn532.setRFField(0x00, 0x01)) {
    CombiSerial.println("RF field enabled.");
  } else {
    CombiSerial.println("WARNING: Failed to enable RF field.");
  }

  uint32_t rfCfg     = pn532.readRegister(kCiuRfCfgRegister);
  uint8_t  rfCfgByte = (uint8_t)(rfCfg & 0xFF);
  uint8_t  boosted   = (uint8_t)((rfCfgByte & 0x8F) | 0x70);
  if (pn532.writeRegister(kCiuRfCfgRegister, boosted)) {
    CombiSerial.print("RX gain boosted: 0x");
    printHexByte(rfCfgByte);
    CombiSerial.print(" -> 0x");
    printHexByte(boosted);
    CombiSerial.println();
  } else {
    CombiSerial.println("WARNING: Failed to boost RX gain.");
  }

  CombiSerial.println("Ready. Present NTAG216 tag.");
  initialized = true;
  lastHealthyAt = millis();
#ifdef HUNT_TEST_RIG
  testRigReader.setField(testRig.wandPresent());
#endif
}

bool tryInitPn532() {
  unstickI2cBusIfNeeded();
  Wire.begin(kI2cSdaPin, kI2cSclPin);
  drainPn532IfReady();

  pn532.begin();
  uint32_t versionData = pn532.getFirmwareVersion();
  if (!versionData) return false;

  configurePn532(versionData);
  return true;
}

// ─── Spot Outcome ───────────────────────────────────────────────────────────

// The one place that tells the visitor what happened. Lights and sound go here.
void reportOutcome(SpotOutcome outcome) {
  switch (outcome) {
    case SpotOutcome::kCollected:
      CombiSerial.print("SUCCESS: spot ");
      CombiSerial.print(spotId);
      CombiSerial.print(" written to year ");
      CombiSerial.println(huntYear);
      break;
    case SpotOutcome::kAlreadyCollected:
      CombiSerial.print("ALREADY COLLECTED: spot ");
      CombiSerial.print(spotId);
      CombiSerial.print(" year ");
      CombiSerial.println(huntYear);
      break;
    case SpotOutcome::kTryAgain:
      CombiSerial.println("TRY AGAIN: hold the wand still until it is done.");
      break;
    case SpotOutcome::kNotSetUp:
      CombiSerial.println("NOT SET UP: initialize this wand first. Nothing was written.");
      break;
    case SpotOutcome::kNoRoom:
      CombiSerial.println("NO ROOM: the wand is full. Shorten Record 1. Nothing was written.");
      break;
  }
}

void handleTag(const uint8_t* uid, uint8_t uidLength) {
  const uint32_t now = millis();
  if (sameUid(uid, uidLength) && (now - lastSeenAt) < kReadDebounceMs) {
    lastSeenAt = now;  // A wand held in place is handled once.
    return;
  }

  CombiSerial.println();
  CombiSerial.print("Tag UID(");
  CombiSerial.print(uidLength);
  CombiSerial.print("): ");
  printUid(uid, uidLength);
  CombiSerial.println();

  if (uidLength != 7) {
    CombiSerial.println("Not NTAG21x/Ultralight (UID != 7 bytes), skipping write.");
  } else if (!isConfigured()) {
    CombiSerial.println("NOT CONFIGURED: set the hunt year and spot ID first. Nothing was written.");
  } else {
    const SpotOutcome outcome =
        spotWriter.collect(wandPages, uid, uidLength, huntYear, spotId);
    reportOutcome(outcome);
    if (outcome == SpotOutcome::kTryAgain) return;
  }
  rememberUid(uid, uidLength);
}

// ─── Setup ──────────────────────────────────────────────────────────────────

void setup() {
  CombiSerial.begin(115200);
  delay(200);

  pinMode(kLedPin, OUTPUT);
  digitalWrite(kLedPin, kLedOff);
  pinMode(kButtonPin, INPUT_PULLUP);

  initBLE();

  loadConfig();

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
  CombiSerial.print(spotId);
  CombiSerial.print(" huntYear=");
  CombiSerial.println(huntYear);
  CombiSerial.println("Hold button 9 to enable BLE");

  CombiSerial.print("Settling ");
  CombiSerial.print(kPn532BootDelayMs);
  CombiSerial.println(" ms...");
  delay(kPn532BootDelayMs);

  if (!tryInitPn532()) {
    CombiSerial.println("PN532 not detected. Will retry every 2 s.");
    lastRetryAt = millis();
    digitalWrite(kLedPin, kLedOn);
  }
}

// ─── Loop ───────────────────────────────────────────────────────────────────

void loop() {
  tickBLE(kButtonPin);
  handleSerialInput();

  if (!initialized) {
    const uint32_t now = millis();
    if (now - lastRetryAt >= kRetryIntervalMs) {
      lastRetryAt = now;
      if (!tryInitPn532()) {
        CombiSerial.println("PN532 still not detected, retrying...");
        digitalWrite(kLedPin, digitalRead(kLedPin) == kLedOn ? kLedOff : kLedOn);
      } else {
        digitalWrite(kLedPin, kLedOff);
      }
    }
    delay(50);
    return;
  }

#ifdef HUNT_TEST_RIG
  if (!testRig.wandPresent()) {
    delay(5);
    return;
  }
#endif

  uint8_t uid[10];  // The library copies whatever length the tag reports.
  uint8_t uidLength = 0;
  if (pn532.readPassiveTargetID(PN532_MIFARE_ISO14443A, uid, &uidLength)) {
    lastHealthyAt = millis();
    handleTag(uid, uidLength);
  } else if (millis() - lastHealthyAt >= kHealthCheckIntervalMs) {
    if (pn532.getFirmwareVersion()) {
      lastHealthyAt = millis();
    } else {
      CombiSerial.println("PN532 lost. Will retry every 2 s.");
      initialized = false;
      lastRetryAt = millis();
      digitalWrite(kLedPin, kLedOn);
    }
  }

  delay(kPollIntervalMs);
}
