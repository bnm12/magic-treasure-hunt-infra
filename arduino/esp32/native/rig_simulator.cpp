// Stands in for both test rig boards, so tools/rig can be tested without them.
// The spot box half runs the real SpotWriter and TestRig code against a tag in
// memory. Lines are prefixed with "box " or "helper " in both directions.

#include <stdio.h>
#include <stdlib.h>

#include <iostream>
#include <memory>
#include <sstream>
#include <string>

#include "../SpotWriter.h"
#include "../TestRig.h"

namespace {

constexpr uint8_t kUid[7] = {0x04, 0xA1, 0xB2, 0xC3, 0xD4, 0xE5, 0xF6};
constexpr char kUidText[] = "04a1b2c3d4e5f6";
constexpr size_t kCapacity = 496;  // NTAG215

class MemoryTag : public TagPages {
 public:
  MemoryTag() {
    memory[12] = 0xE1;
    memory[13] = 0x10;
    memory[14] = kCapacity / 8;
    memory[16] = 0x03;
    memory[18] = 0xFE;
  }
  bool read(uint8_t firstPage, uint8_t out[16]) override {
    memcpy(out, memory + firstPage * 4, 16);
    return true;
  }
  bool write(uint8_t page, const uint8_t data[4]) override {
    memcpy(memory + page * 4, data, 4);
    return true;
  }
  uint8_t memory[16 + kCapacity + 32] = {0};
};

void reply(const char* board, const std::string& line) {
  std::cout << board << ' ' << line << std::endl;
}

MemoryTag tag;
int spotId = 0;
int huntYear = 0;
int savedSpotId = 0;
int savedHuntYear = 0;
std::unique_ptr<SpotWriter> spotWriter = std::make_unique<SpotWriter>();

class SimulatedBoard : public TestRigBoard {
 public:
  void setField(bool) override {}
  bool readerReady() override { return true; }
  uint32_t countReads(uint32_t attempts) override { return attempts; }
  bool writePages(const uint8_t uid[7], uint8_t firstPage,
                  const uint8_t* data, size_t length) override {
    if (memcmp(uid, kUid, sizeof(kUid)) != 0) return false;
    if (firstPage < 4 || firstPage * 4 + length > 16 + kCapacity) return false;
    memcpy(tag.memory + firstPage * 4, data, length);
    return true;
  }
  void forgetConfig() override { spotId = huntYear = 0; }
  void restart() override {
    spotWriter = std::make_unique<SpotWriter>();
    spotId = savedSpotId;
    huntYear = savedHuntYear;
  }
  void say(const char* line) override { reply("box", line); }
};

SimulatedBoard board;
TestRig testRig(tag, board);

void printConfig() {
  reply("box", "CONFIG:" + std::to_string(spotId) + "," +
                   std::to_string(huntYear));
}

// Same wording as reportOutcome in esp32.ino.
void tap() {
  if (spotId == 0 || huntYear == 0) {
    reply("box", "NOT CONFIGURED: set the hunt year and spot ID first.");
    return;
  }
  const std::string spot = std::to_string(spotId);
  const std::string year = std::to_string(huntYear);
  switch (spotWriter->collect(testRig, kUid, sizeof(kUid),
                              static_cast<uint16_t>(huntYear),
                              static_cast<uint8_t>(spotId))) {
    case SpotOutcome::kCollected:
      return reply("box", "SUCCESS: spot " + spot + " written to year " + year);
    case SpotOutcome::kAlreadyCollected:
      return reply("box", "ALREADY COLLECTED: spot " + spot + " year " + year);
    case SpotOutcome::kTryAgain:
      return reply("box", "TRY AGAIN: hold the wand still until it is done.");
    case SpotOutcome::kNotSetUp:
      return reply("box", "NOT SET UP: initialize this wand first.");
    case SpotOutcome::kNoRoom:
      return reply("box", "NO ROOM: the wand is full.");
  }
}

void boxCommand(const std::string& line) {
  if (line.size() > LineBuffer::kMaxLineLength) {
    return reply("box", "ERROR: line too long");
  }
  if (testRig.handleCommand(line.data(), line.size())) {
    if (line == "test:present") tap();
  } else if (line == "getConfig") {
    printConfig();
  } else if (line.rfind("setSpot:", 0) == 0) {
    savedSpotId = spotId = atoi(line.c_str() + 8);
    printConfig();
    reply("box", "OK: Config saved to EEPROM.");
  } else if (line.rfind("setYear:", 0) == 0) {
    savedHuntYear = huntYear = atoi(line.c_str() + 8);
    printConfig();
    reply("box", "OK: Config saved to EEPROM.");
  } else {
    reply("box", "Commands:");
  }
}

void helperCommand(const std::string& line) {
  std::istringstream words(line);
  std::string command;
  words >> command;
  if (command == "hello") {
    reply("helper", "OK hunt-test-helper chip=000000 reader=92");
  } else if (command == "uid") {
    reply("helper", std::string("OK ") + kUidText);
  } else if (command == "read") {
    std::string hex;
    char digits[3];
    for (size_t i = 0; i < kCapacity; ++i) {
      snprintf(digits, sizeof(digits), "%02x", tag.memory[16 + i]);
      hex += digits;
    }
    reply("helper", std::string("OK ") + kUidText + " " +
                        std::to_string(kCapacity) + " " + hex);
  } else if (command == "write") {
    std::string uid, hex;
    size_t page = 0;
    words >> uid >> page >> hex;
    if (uid != kUidText) return reply("helper", "ERR another tag is present");
    if (page < 4 || page * 4 + hex.size() / 2 > 16 + kCapacity) {
      return reply("helper", "ERR outside user memory");
    }
    for (size_t i = 0; i < hex.size() / 2; ++i) {
      tag.memory[page * 4 + i] = static_cast<uint8_t>(
          strtoul(hex.substr(i * 2, 2).c_str(), nullptr, 16));
    }
    reply("helper", "OK written");
  } else if (command == "signal") {
    std::string count;
    words >> count;
    reply("helper", "OK " + count + "/" + count);
  } else {
    reply("helper", "ERR unknown command");
  }
}

}  // namespace

int main() {
  std::string line;
  while (std::getline(std::cin, line)) {
    if (!line.empty() && line.back() == '\r') line.pop_back();
    if (line.rfind("box ", 0) == 0) {
      boxCommand(line.substr(4));
    } else if (line.rfind("helper ", 0) == 0) {
      helperCommand(line.substr(7));
    }
  }
  return 0;
}
