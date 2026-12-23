#ifndef TEST_RIG_H
#define TEST_RIG_H

// Only for the automated hardware test rig. The spot box firmware includes this
// when built with -DHUNT_TEST_RIG. Never use such a build at an event: it keeps
// its reader off until the test runner turns it on.
//
// Portable, so tools/rig can run the same code in its simulator.

#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

#include "LineBuffer.h"
#include "SpotWriter.h"

// What the test rig needs from the board it runs on.
class TestRigBoard {
 public:
  virtual ~TestRigBoard() = default;
  virtual void setField(bool on) = 0;
  virtual bool readerReady() = 0;
  // Selects and reads the tag this many times and returns the successes.
  virtual uint32_t countReads(uint32_t attempts) = 0;
  // Writes whole 4-byte pages to the matching 7-byte UID within user memory.
  virtual bool writePages(const uint8_t uid[7], uint8_t firstPage,
                          const uint8_t* data, size_t length) = 0;
  virtual void forgetConfig() = 0;
  virtual void restart() = 0;
  virtual void say(const char* line) = 0;
};

// Passes page access on to the reader, and can switch the reader off after a
// chosen number of page writes. To the box that looks like a lifted wand.
class TestRig : public TagPages {
 public:
  TestRig(TagPages& pages, TestRigBoard& board) : pages_(pages), board_(board) {}

  bool wandPresent() const { return present_; }

  bool read(uint8_t firstPage, uint8_t out[16]) override {
    return present_ && pages_.read(firstPage, out);
  }

  uint8_t readRange(uint8_t firstPage, uint8_t pageCount,
                    uint8_t* out) override {
    return present_ ? pages_.readRange(firstPage, pageCount, out) : 0;
  }

  bool write(uint8_t page, const uint8_t data[4]) override {
    if (!present_) return false;
    if (liftArmed_ && writes_ >= liftAfter_) {
      lift();
      return false;
    }
    if (!pages_.write(page, data)) return false;
    ++writes_;
    if (liftArmed_ && writes_ >= liftAfter_) lift();
    return true;
  }

  // Returns false when the line is not a test command.
  bool handleCommand(const char* line, size_t length) {
    constexpr char kPrefix[] = "test:";
    constexpr size_t kPrefixLength = sizeof(kPrefix) - 1;
    if (length < kPrefixLength || memcmp(line, kPrefix, kPrefixLength) != 0) {
      return false;
    }
    const char* command = line + kPrefixLength;
    const size_t commandLength = length - kPrefixLength;
    uint32_t value = 0;
    char reply[48];

    if (is(command, commandLength, "hello")) {
      board_.say(board_.readerReady() ? "TEST:OK hello reader=ok"
                                      : "TEST:OK hello reader=missing");
    } else if (is(command, commandLength, "present")) {
      writes_ = 0;
      present_ = true;
      board_.setField(true);
      board_.say("TEST:OK present");
    } else if (is(command, commandLength, "away")) {
      present_ = false;
      liftArmed_ = false;
      board_.setField(false);
      board_.say("TEST:OK away");
    } else if (is(command, commandLength, "writes")) {
      snprintf(reply, sizeof(reply), "TEST:OK writes %lu",
               static_cast<unsigned long>(writes_));
      board_.say(reply);
    } else if (number(command, commandLength, "liftAfter:", 0, 1000, &value)) {
      liftAfter_ = value;
      liftArmed_ = true;
      board_.say("TEST:OK liftAfter");
    } else if (number(command, commandLength, "signal:", 1, 200, &value)) {
      const uint32_t good = board_.countReads(value);
      board_.setField(present_);
      snprintf(reply, sizeof(reply), "TEST:OK signal %lu/%lu",
               static_cast<unsigned long>(good),
               static_cast<unsigned long>(value));
      board_.say(reply);
    } else if (is(command, commandLength, "forgetConfig")) {
      board_.forgetConfig();
      board_.say("TEST:OK forgetConfig");
    } else if (commandLength > 6 && memcmp(command, "write ", 6) == 0) {
      handleWrite(command + 6, commandLength - 6);
    } else if (is(command, commandLength, "restart")) {
      board_.say("TEST:OK restart");
      board_.restart();
    } else {
      board_.say("TEST:ERROR unknown command");
    }
    return true;
  }

 private:
  static bool is(const char* text, size_t length, const char* expected) {
    return length == strlen(expected) && memcmp(text, expected, length) == 0;
  }

  static bool number(const char* text, size_t length, const char* name,
                     uint32_t low, uint32_t high, uint32_t* value) {
    const size_t nameLength = strlen(name);
    return length > nameLength && memcmp(text, name, nameLength) == 0 &&
           parseStrictUint(text + nameLength, length - nameLength, low, high,
                           value);
  }

  static int hexNibble(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
  }

  static size_t decodeHex(const char* text, size_t textLength, uint8_t* out,
                          size_t capacity) {
    if (textLength == 0 || (textLength % 2) != 0 || textLength / 2 > capacity) {
      return 0;
    }
    for (size_t i = 0; i < textLength; i += 2) {
      const int high = hexNibble(text[i]);
      const int low = hexNibble(text[i + 1]);
      if (high < 0 || low < 0) return 0;
      out[i / 2] = static_cast<uint8_t>((high << 4) | low);
    }
    return textLength / 2;
  }

  void handleWrite(const char* args, size_t argsLength) {
    // Format: <14-hex-uid> <page> <hex-data> (up to 32 bytes / 8 pages).
    const char* firstSpace =
        static_cast<const char*>(memchr(args, ' ', argsLength));
    if (firstSpace == nullptr) {
      board_.say("TEST:ERR usage");
      return;
    }
    const size_t uidLen = static_cast<size_t>(firstSpace - args);
    const char* rest = firstSpace + 1;
    const size_t restLen = argsLength - uidLen - 1;
    const char* secondSpace =
        static_cast<const char*>(memchr(rest, ' ', restLen));
    if (secondSpace == nullptr) {
      board_.say("TEST:ERR usage");
      return;
    }
    const size_t pageLen = static_cast<size_t>(secondSpace - rest);
    const char* hexPtr = secondSpace + 1;
    const size_t hexLen = restLen - pageLen - 1;

    uint8_t uid[7];
    uint32_t page = 0;
    uint8_t data[32];
    const size_t dataLen = decodeHex(hexPtr, hexLen, data, sizeof(data));
    if (uidLen != 14 || decodeHex(args, uidLen, uid, sizeof(uid)) != 7 ||
        !parseStrictUint(rest, pageLen, 4, 225, &page) || dataLen == 0 ||
        (dataLen % 4) != 0) {
      board_.say("TEST:ERR usage");
      return;
    }
    const bool ok =
        board_.writePages(uid, static_cast<uint8_t>(page), data, dataLen);
    board_.setField(present_);
    board_.say(ok ? "TEST:OK written" : "TEST:ERR write failed");
  }

  void lift() {
    present_ = false;
    liftArmed_ = false;
    board_.setField(false);
    char line[40];
    snprintf(line, sizeof(line), "TEST:LIFTED after %lu",
             static_cast<unsigned long>(writes_));
    board_.say(line);
  }

  TagPages& pages_;
  TestRigBoard& board_;
  bool present_ = false;
  bool liftArmed_ = false;
  uint32_t liftAfter_ = 0;
  uint32_t writes_ = 0;
};

#endif
