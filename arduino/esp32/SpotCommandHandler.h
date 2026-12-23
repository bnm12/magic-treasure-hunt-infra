#ifndef SPOT_COMMAND_HANDLER_H
#define SPOT_COMMAND_HANDLER_H

#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

#include "LineBuffer.h"
#include "SpotConfig.h"

// Host interface for SpotCommandHandler so command routing is testable without
// Arduino, EEPROM, or BLE.
class SpotCommandHost {
 public:
  virtual ~SpotCommandHost() = default;
  virtual bool persistConfig(bool changed) = 0;
  virtual void onConfigSaved(uint16_t year, uint8_t spotId) = 0;
  virtual void say(const char* line) = 0;
  // Optional hook for test-rig commands. Returns true when handled.
  virtual bool handleExtraCommand(const char* /*cmd*/, size_t /*len*/) {
    return false;
  }
};

// Routes trimmed single-line configuration commands (`getConfig`, `setSpot:`,
// `setYear:`) and emits the exact wire replies expected by Spot Configurator.
class SpotCommandHandler {
 public:
  SpotCommandHandler(SpotConfig& config, SpotCommandHost& host)
      : config_(config), host_(host) {}

  void printConfig() {
    char line[32];
    snprintf(line, sizeof(line), "CONFIG:%u,%u",
             static_cast<unsigned>(config_.spotId()),
             static_cast<unsigned>(config_.huntYear()));
    host_.say(line);
  }

  void handleLine(const char* raw, size_t rawLen) {
    if (raw == nullptr) return;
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
    if (host_.handleExtraCommand(cmd, len)) return;

    if (len == 9 && memcmp(cmd, "getConfig", 9) == 0) {
      printConfig();
      return;
    }

    if (len >= 8 && memcmp(cmd, "setSpot:", 8) == 0) {
      uint32_t val = 0;
      if (parseStrictUint(cmd + 8, len - 8, SpotConfig::kMinSpotId,
                          SpotConfig::kMaxSpotId, &val)) {
        const bool changed = config_.setSpot(static_cast<uint8_t>(val));
        char reply[32];
        snprintf(reply, sizeof(reply), "OK: spotId = %u",
                 static_cast<unsigned>(config_.spotId()));
        host_.say(reply);
        saveAndReport(changed);
      } else {
        host_.say("ERROR: spot must be 1-64");
      }
      return;
    }

    if (len >= 8 && memcmp(cmd, "setYear:", 8) == 0) {
      uint32_t val = 0;
      if (parseStrictUint(cmd + 8, len - 8, SpotConfig::kMinHuntYear,
                          SpotConfig::kMaxHuntYear, &val)) {
        const bool changed = config_.setYear(static_cast<uint16_t>(val));
        char reply[32];
        snprintf(reply, sizeof(reply), "OK: huntYear = %u",
                 static_cast<unsigned>(config_.huntYear()));
        host_.say(reply);
        saveAndReport(changed);
      } else {
        host_.say("ERROR: year must be 2000-2100");
      }
      return;
    }

    host_.say("Commands:");
    host_.say("  'getConfig'");
    host_.say("  'setSpot: X' (1-64)");
    host_.say("  'setYear: YYYY' (2000-2100)");
  }

 private:
  void saveAndReport(bool changed) {
    if (host_.persistConfig(changed)) {
      printConfig();
      host_.say("OK: Config saved to EEPROM.");
      host_.onConfigSaved(config_.huntYear(), config_.spotId());
    } else {
      host_.say("ERROR: EEPROM commit failed.");
    }
  }

  SpotConfig& config_;
  SpotCommandHost& host_;
};

#endif
