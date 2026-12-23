#ifndef PN532_READER_H
#define PN532_READER_H

#include <Arduino.h>
#include <Wire.h>
#include <string.h>

#include "SpotWriter.h"

// Direct PN532 I2C driver: owns bus recovery, RF configuration, health checks,
// and Type 2 page reads/writes (implementing TagPages) without Elechouse's
// NACK-and-reread or 1 ms polling overhead.
class Pn532Reader : public TagPages {
 public:
  static constexpr uint8_t kI2cAddress = 0x24;
  // PN532 supports Fast-Mode I2C up to 400 kHz.
  static constexpr uint32_t kI2cClockHz = 400000;
  // Keep passive retries short so idle polling returns quickly (~50 ms),
  // keeping BLE button, serial input, and feedback animations responsive.
  static constexpr uint8_t kPassiveActivationRetries = 0x05;
  static constexpr uint16_t kPollTimeoutMs = 150;
  static constexpr uint16_t kCiuRfCfgRegister = 0x6316;

  Pn532Reader(TwoWire& wire, uint8_t sdaPin, uint8_t sclPin)
      : wire_(wire), sdaPin_(sdaPin), sclPin_(sclPin) {}

  bool isReady() const { return ready_; }
  uint32_t firmwareVersion() const { return firmwareVersion_; }
  uint8_t rfCfgBefore() const { return rfCfgBefore_; }
  uint8_t rfCfgAfter() const { return rfCfgAfter_; }
  bool rfFieldEnabled() const { return rfFieldOk_; }
  bool rfGainBoosted() const { return rfGainBoosted_; }
  bool busRecovered() const { return busRecovered_; }

  bool init(bool leaveFieldOn = true) {
    busRecovered_ = unstickI2cBusIfNeeded();
    wire_.begin(sdaPin_, sclPin_);
    wire_.setClock(kI2cClockHz);
    drainBufferedResponse();

    firmwareVersion_ = 0;
    for (uint8_t attempt = 0; attempt < 3 && firmwareVersion_ == 0; ++attempt) {
      if (attempt > 0) delay(20);
      firmwareVersion_ = readFirmwareVersion();
    }
    if (!firmwareVersion_) {
      ready_ = false;
      return false;
    }

    setPassiveActivationRetries(kPassiveActivationRetries);
    samConfig();
    rfFieldOk_ = setField(leaveFieldOn);

    uint8_t rfCfg = 0;
    if (readRegister(kCiuRfCfgRegister, &rfCfg)) {
      rfCfgBefore_ = rfCfg;
      rfCfgAfter_ = static_cast<uint8_t>((rfCfgBefore_ & 0x8F) | 0x70);
      rfGainBoosted_ = writeRegister(kCiuRfCfgRegister, rfCfgAfter_);
    } else {
      rfCfgBefore_ = 0;
      rfCfgAfter_ = 0;
      rfGainBoosted_ = false;
    }

    ready_ = true;
    return true;
  }

  void markLost() { ready_ = false; }

  bool setField(bool on) {
    const uint8_t cmd[] = {kCmdRfConfiguration, 0x01,
                           static_cast<uint8_t>(on ? 0x01 : 0x00)};
    return transact(cmd, sizeof(cmd), nullptr, 0, 50, on ? 1150 : 4500) == 0;
  }

  bool pollTarget(uint8_t uid[10], uint8_t* uidLength,
                  uint16_t timeoutMs = kPollTimeoutMs) {
    if (!ready_) return false;
    const uint8_t cmd[] = {kCmdInListPassiveTarget, 0x01, kBaudTypeA106};
    // 20 payload bytes cover all 4-, 7-, and 10-byte Type 2 / MIFARE UIDs
    // (6 header bytes + up to 10 UID bytes) while keeping the I2C read <= 30 B.
    uint8_t resp[20];
    // PN532 InListPassiveTarget takes ~21.0 ms when a tag is in the field.
    // Waiting 20.9 ms quietly avoids interrupting its 80C51 CPU over I2C and
    // lets the first direct read collect the response frame cleanly.
    const uint16_t quietUs = timeoutMs >= 25 ? 20900 : 0;
    const int16_t len =
        transact(cmd, sizeof(cmd), resp, sizeof(resp), timeoutMs, quietUs);
    if (len < 7 || resp[0] != 1) return false;
    const uint8_t nfcidLen = resp[5];
    if (nfcidLen == 0 || nfcidLen > 10 ||
        static_cast<int16_t>(6 + nfcidLen) > len) {
      return false;
    }
    memcpy(uid, resp + 6, nfcidLen);
    *uidLength = nfcidLen;
    return true;
  }

  bool checkHealth() {
    if (!ready_) return false;
    if (readFirmwareVersion() != 0) return true;
    ready_ = false;
    return false;
  }

  // Talks to the tag through PN532 InDataExchange directly so pages past 63
  // work, all 16 bytes of READ are kept, and refused writes report failure.
  bool read(uint8_t firstPage, uint8_t out[16]) override {
    const uint8_t cmd[] = {kCmdInDataExchange, kTagNumber, kTagRead, firstPage};
    uint8_t resp[17];
    const int16_t len =
        transact(cmd, sizeof(cmd), resp, sizeof(resp), 100, 4500);
    if (len != 17 || (resp[0] & 0x3F) != 0) return false;
    memcpy(out, resp + 1, 16);
    return true;
  }

  // Uses NTAG21x FAST_READ (0x3A) over InCommunicateThru (0x42) to fetch up to
  // 28 consecutive pages (112 B, fitting inside the 128 B ESP32 Wire buffer)
  // in a single RF exchange.
  uint8_t readRange(uint8_t firstPage, uint8_t pageCount,
                    uint8_t* out) override {
    if (pageCount == 0) return 0;
    uint8_t count =
        pageCount > kMaxFastReadPages ? kMaxFastReadPages : pageCount;
    const uint16_t maxFromPage = static_cast<uint16_t>(256 - firstPage);
    if (count > maxFromPage) count = static_cast<uint8_t>(maxFromPage);

    const uint8_t endPage = static_cast<uint8_t>(firstPage + count - 1);
    // InCommunicateThru (0x42) sends a raw ISO14443A frame with auto CRC_A;
    // PN532's InDataExchange (0x40) predates NTAG21x FAST_READ (0x3A).
    const uint8_t cmd[] = {kCmdInCommunicateThru, kTagFastRead, firstPage,
                           endPage};
    const uint8_t expectedLen = static_cast<uint8_t>(1 + count * 4);
    uint8_t resp[1 + kMaxFastReadPages * 4];
    // Calibrated just below actual PN532 completion (~2.6 ms + 0.65 ms/page)
    // to eliminate I2C polling contention on the PN532's 80C51 CPU.
    const uint16_t quietUs = static_cast<uint16_t>(1800 + count * 640);
    const int16_t len =
        transact(cmd, sizeof(cmd), resp, expectedLen, 100, quietUs);
    if (len != expectedLen || (resp[0] & 0x3F) != 0) return 0;
    memcpy(out, resp + 1, static_cast<size_t>(count) * 4);
    return count;
  }

  bool write(uint8_t page, const uint8_t data[4]) override {
    const uint8_t cmd[] = {kCmdInDataExchange, kTagNumber, kTagWrite, page,
                           data[0], data[1], data[2], data[3]};
    uint8_t resp[1];
    // NTAG21x EEPROM write + PN532 framing completes in ~7.0 ms.
    const int16_t len =
        transact(cmd, sizeof(cmd), resp, sizeof(resp), 100, 6900);
    return len == 1 && (resp[0] & 0x3F) == 0;
  }

 private:
  static constexpr uint8_t kHostToPn532 = 0xD4;
  static constexpr uint8_t kPn532ToHost = 0xD5;
  static constexpr uint8_t kCmdGetFirmwareVersion = 0x02;
  static constexpr uint8_t kCmdReadRegister = 0x06;
  static constexpr uint8_t kCmdWriteRegister = 0x08;
  static constexpr uint8_t kCmdSamConfiguration = 0x14;
  static constexpr uint8_t kCmdRfConfiguration = 0x32;
  static constexpr uint8_t kCmdInDataExchange = 0x40;
  static constexpr uint8_t kCmdInCommunicateThru = 0x42;
  static constexpr uint8_t kCmdInListPassiveTarget = 0x4A;
  static constexpr uint8_t kBaudTypeA106 = 0x00;
  static constexpr uint8_t kTagNumber = 1;
  static constexpr uint8_t kTagRead = 0x30;
  static constexpr uint8_t kTagFastRead = 0x3A;
  static constexpr uint8_t kTagWrite = 0xA2;
  // Max payload bytes read in one I2C response frame (FAST_READ 28 pages =
  // 1 status + 112 data = 113 B; total I2C frame = 123 B <= 128 B Wire buffer).
  static constexpr uint8_t kMaxPayloadBytes = 116;
  static constexpr uint8_t kFrameOverhead = 10;

  uint32_t readFirmwareVersion() {
    const uint8_t cmd[] = {kCmdGetFirmwareVersion};
    uint8_t resp[4];
    if (transact(cmd, sizeof(cmd), resp, sizeof(resp), 100, 800) != 4) return 0;
    return (static_cast<uint32_t>(resp[0]) << 24) |
           (static_cast<uint32_t>(resp[1]) << 16) |
           (static_cast<uint32_t>(resp[2]) << 8) | resp[3];
  }

  bool samConfig() {
    const uint8_t cmd[] = {kCmdSamConfiguration, 0x01, 0x14, 0x01};
    return transact(cmd, sizeof(cmd), nullptr, 0, 100, 800) == 0;
  }

  bool setPassiveActivationRetries(uint8_t maxRetries) {
    const uint8_t cmd[] = {kCmdRfConfiguration, 0x05, 0xFF, 0x01, maxRetries};
    return transact(cmd, sizeof(cmd), nullptr, 0, 100, 800) == 0;
  }

  bool readRegister(uint16_t reg, uint8_t* value) {
    const uint8_t cmd[] = {kCmdReadRegister, static_cast<uint8_t>(reg >> 8),
                           static_cast<uint8_t>(reg & 0xFF)};
    uint8_t resp[1];
    if (transact(cmd, sizeof(cmd), resp, sizeof(resp), 100, 800) != 1) {
      return false;
    }
    *value = resp[0];
    return true;
  }

  bool writeRegister(uint16_t reg, uint8_t value) {
    const uint8_t cmd[] = {kCmdWriteRegister, static_cast<uint8_t>(reg >> 8),
                           static_cast<uint8_t>(reg & 0xFF), value};
    return transact(cmd, sizeof(cmd), nullptr, 0, 100, 800) == 0;
  }

  // Sends one host-to-PN532 command, verifies the ACK frame, and reads the
  // response frame in a single I2C read. Returns response payload length on
  // success or -1 on transport/frame/timeout error.
  int16_t transact(const uint8_t* cmd, uint8_t cmdLen, uint8_t* out,
                   uint8_t maxOutLen, uint16_t timeoutMs,
                   uint16_t quietWaitUs = 0) {
    if (cmdLen == 0 || cmdLen > 32 || maxOutLen > kMaxPayloadBytes) return -1;
    if (!writeCommandFrame(cmd, cmdLen)) return -1;
    if (!readAckFrame(20)) return -1;
    return readResponseFrame(cmd[0], out, maxOutLen, timeoutMs, quietWaitUs);
  }

  bool writeCommandFrame(const uint8_t* cmd, uint8_t cmdLen) {
    uint8_t frame[40];
    const uint8_t len = static_cast<uint8_t>(cmdLen + 1);
    frame[0] = 0x00;
    frame[1] = 0x00;
    frame[2] = 0xFF;
    frame[3] = len;
    frame[4] = static_cast<uint8_t>(0x00 - len);
    frame[5] = kHostToPn532;
    uint8_t sum = kHostToPn532;
    for (uint8_t i = 0; i < cmdLen; ++i) {
      frame[6 + i] = cmd[i];
      sum = static_cast<uint8_t>(sum + cmd[i]);
    }
    frame[6 + cmdLen] = static_cast<uint8_t>(0x00 - sum);
    frame[7 + cmdLen] = 0x00;

    wire_.beginTransmission(kI2cAddress);
    const size_t total = static_cast<size_t>(cmdLen) + 8;
    if (wire_.write(frame, total) != total) {
      wire_.endTransmission();
      return false;
    }
    return wire_.endTransmission() == 0;
  }

  // Sleeps quietly without touching the I2C bus so the PN532's 80C51 runs at
  // full speed, yielding periodically to keep the ESP32 watchdog and BLE happy.
  static void sleepQuietlyUs(uint16_t waitUs) {
    uint16_t remaining = waitUs;
    while (remaining > 5000) {
      delayMicroseconds(5000);
      yield();
      remaining -= 5000;
    }
    if (remaining > 0) delayMicroseconds(remaining);
  }

  // Reads the 6-byte ACK frame directly in one I2C read after a brief pause.
  bool readAckFrame(uint16_t timeoutMs) {
    static constexpr uint8_t kAck[6] = {0x00, 0x00, 0xFF, 0x00, 0xFF, 0x00};
    const uint32_t startUs = micros();
    const uint32_t timeoutUs = static_cast<uint32_t>(timeoutMs) * 1000UL;
    delayMicroseconds(280);
    while (true) {
      if (wire_.requestFrom(kI2cAddress, static_cast<uint8_t>(7)) == 7) {
        const uint8_t rdy = wire_.read();
        uint8_t buf[6];
        for (uint8_t i = 0; i < 6; ++i) buf[i] = wire_.read();
        if ((rdy & 0x01) != 0) {
          return memcmp(buf, kAck, sizeof(kAck)) == 0;
        }
      } else {
        while (wire_.available()) wire_.read();
      }
      if (micros() - startUs >= timeoutUs) return false;
      delayMicroseconds(150);
    }
  }

  // Polls the 1-byte PN532 I2C RDY status without consuming the pending frame.
  bool waitReady(uint32_t startUs, uint32_t timeoutUs) {
    uint32_t lastYieldUs = micros();
    while (true) {
      if (wire_.requestFrom(kI2cAddress, static_cast<uint8_t>(1)) == 1) {
        if ((wire_.read() & 0x01) != 0) return true;
      }
      const uint32_t elapsedUs = micros() - startUs;
      if (elapsedUs >= timeoutUs) return false;
      if (elapsedUs < 30000UL) {
        delayMicroseconds(250);
        if (micros() - lastYieldUs >= 4000UL) {
          yield();
          lastYieldUs = micros();
        }
      } else {
        delay(1);
        lastYieldUs = micros();
      }
    }
  }

  int16_t readResponseFrame(uint8_t expectedCmd, uint8_t* out,
                            uint8_t maxOutLen, uint16_t timeoutMs,
                            uint16_t quietWaitUs) {
    const uint32_t startUs = micros();
    const uint32_t timeoutUs = static_cast<uint32_t>(timeoutMs) * 1000UL;
    if (quietWaitUs > 0) {
      const uint16_t clamped =
          static_cast<uint32_t>(quietWaitUs) < timeoutUs
              ? quietWaitUs
              : static_cast<uint16_t>(timeoutUs);
      sleepQuietlyUs(clamped);
    }

    const uint8_t readLen = static_cast<uint8_t>(kFrameOverhead + maxOutLen);
    uint8_t raw[kFrameOverhead + kMaxPayloadBytes];
    size_t got = 0;

    // For compact responses (<= 32 B), try reading the whole frame directly
    // right after quietWaitUs to avoid an extra 1-byte RDY transaction.
    if (readLen <= 32) {
      got = wire_.requestFrom(kI2cAddress, readLen);
      for (size_t i = 0; i < got; ++i) {
        raw[i] = wire_.available() ? static_cast<uint8_t>(wire_.read()) : 0;
      }
      if (got < kFrameOverhead || (raw[0] & 0x01) == 0) {
        got = 0;
      }
    }

    if (got == 0) {
      if (!waitReady(startUs, timeoutUs)) return -1;
      got = wire_.requestFrom(kI2cAddress, readLen);
      for (size_t i = 0; i < got; ++i) {
        raw[i] = wire_.available() ? static_cast<uint8_t>(wire_.read()) : 0;
      }
    }

    if (got < kFrameOverhead) return -1;
    if ((raw[0] & 0x01) == 0) return -1;
    if (raw[1] != 0x00 || raw[2] != 0x00 || raw[3] != 0xFF) return -1;

    const uint8_t frameLen = raw[4];
    const uint8_t lcs = raw[5];
    if (static_cast<uint8_t>(frameLen + lcs) != 0 || frameLen < 2) return -1;

    const uint8_t dataLen = static_cast<uint8_t>(frameLen - 2);
    if (dataLen > maxOutLen ||
        static_cast<size_t>(kFrameOverhead + dataLen) > got) {
      return -1;
    }

    const uint8_t tfi = raw[6];
    const uint8_t respCmd = raw[7];
    if (tfi != kPn532ToHost ||
        respCmd != static_cast<uint8_t>(expectedCmd + 1)) {
      return -1;
    }

    uint8_t sum = static_cast<uint8_t>(tfi + respCmd);
    for (uint8_t i = 0; i < dataLen; ++i) {
      sum = static_cast<uint8_t>(sum + raw[8 + i]);
    }
    const uint8_t dcs = raw[8 + dataLen];
    if (static_cast<uint8_t>(sum + dcs) != 0) return -1;

    if (dataLen > 0 && out != nullptr) {
      memcpy(out, raw + 8, dataLen);
    }
    return static_cast<int16_t>(dataLen);
  }

  // Clocks out up to 9 SCL pulses if a reset mid-transaction left SDA low.
  bool unstickI2cBusIfNeeded() {
    wire_.end();
    pinMode(sdaPin_, INPUT_PULLUP);
    pinMode(sclPin_, INPUT_PULLUP);
    delay(5);

    if (digitalRead(sdaPin_) == HIGH) return false;

    pinMode(sclPin_, OUTPUT);
    for (int i = 0; i < 9 && digitalRead(sdaPin_) == LOW; ++i) {
      digitalWrite(sclPin_, LOW);
      delayMicroseconds(10);
      digitalWrite(sclPin_, HIGH);
      delayMicroseconds(10);
    }

    pinMode(sdaPin_, OUTPUT);
    digitalWrite(sdaPin_, LOW);
    delayMicroseconds(10);
    digitalWrite(sdaPin_, HIGH);
    delayMicroseconds(10);

    pinMode(sdaPin_, INPUT_PULLUP);
    pinMode(sclPin_, INPUT_PULLUP);
    delayMicroseconds(10);
    return true;
  }

  void drainBufferedResponse() {
    for (uint8_t attempt = 0; attempt < 5; ++attempt) {
      wire_.requestFrom(kI2cAddress, static_cast<uint8_t>(1));
      if (!wire_.available()) break;
      const uint8_t status = wire_.read();
      if ((status & 0x01) == 0) break;

      wire_.requestFrom(kI2cAddress, static_cast<uint8_t>(32));
      while (wire_.available()) wire_.read();
      delay(50);
    }
  }

  TwoWire& wire_;
  uint8_t sdaPin_;
  uint8_t sclPin_;
  bool ready_ = false;
  uint32_t firmwareVersion_ = 0;
  uint8_t rfCfgBefore_ = 0;
  uint8_t rfCfgAfter_ = 0;
  bool rfFieldOk_ = false;
  bool rfGainBoosted_ = false;
  bool busRecovered_ = false;
};

#endif
