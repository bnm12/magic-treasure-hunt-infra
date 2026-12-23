#include <stdio.h>
#include <string.h>

#include <string>
#include <vector>

#include "../SpotCommandHandler.h"
#include "../SpotConfig.h"
#include "../SpotFeedback.h"

namespace {

int failures = 0;

void check(bool condition, const std::string& message) {
  if (!condition) {
    ++failures;
    fprintf(stderr, "FAIL: %s\n", message.c_str());
  }
}

class RecordingHost : public SpotCommandHost {
 public:
  bool persistConfig(bool changed) override {
    persistCalls.push_back(changed);
    return persistOk;
  }
  void onConfigSaved(uint16_t year, uint8_t spotId) override {
    savedEvents.push_back(std::to_string(year) + ":" + std::to_string(spotId));
  }
  void say(const char* line) override { lines.emplace_back(line); }
  bool handleExtraCommand(const char* cmd, size_t len) override {
    if (len >= 5 && memcmp(cmd, "test:", 5) == 0) {
      lines.emplace_back("EXTRA");
      return true;
    }
    return false;
  }

  bool persistOk = true;
  std::vector<bool> persistCalls;
  std::vector<std::string> savedEvents;
  std::vector<std::string> lines;
};

class RecordingFeedback : public SpotFeedback {
 public:
  void onBoot() override { events.emplace_back("boot"); }
  void onReady(bool configured) override {
    events.emplace_back(configured ? "ready:cfg" : "ready:uncfg");
  }
  void onReaderFault() override { events.emplace_back("fault"); }
  void onBleStateChanged(BleState state) override {
    switch (state) {
      case BleState::kIdle:
        events.emplace_back("ble:idle");
        break;
      case BleState::kAdvertising:
        events.emplace_back("ble:adv");
        break;
      case BleState::kConnected:
        events.emplace_back("ble:conn");
        break;
    }
  }
  void onConfigSaved(uint16_t year, uint8_t spotId) override {
    events.emplace_back("saved:" + std::to_string(year) + ":" +
                        std::to_string(spotId));
  }
  void onWandDetected() override { events.emplace_back("wand"); }
  void onOutcome(SpotOutcome outcome) override {
    events.emplace_back("outcome:" + std::to_string(static_cast<int>(outcome)));
  }
  void onUnconfiguredTap() override { events.emplace_back("uncfgTap"); }
  void onUnsupportedTag() override { events.emplace_back("unsupported"); }
  void tick(uint32_t nowMs) override { lastTick = nowMs; }

  std::vector<std::string> events;
  uint32_t lastTick = 0;
};

void testSpotConfig() {
  SpotConfig cfg;
  check(!cfg.isConfigured(), "starts unconfigured");
  check(!cfg.setSpot(0) && !cfg.setSpot(65), "rejects out-of-range spot");
  check(!cfg.setYear(1999) && !cfg.setYear(2101), "rejects out-of-range year");

  check(cfg.setSpot(7) && cfg.spotId() == 7, "sets valid spot");
  check(!cfg.setSpot(7), "same spot reports unchanged");
  check(!cfg.isConfigured(), "still unconfigured without year");

  check(cfg.setYear(2026) && cfg.huntYear() == 2026, "sets valid year");
  check(cfg.isConfigured(), "configured with valid spot and year");

  cfg.forgetInMemory();
  check(!cfg.isConfigured() && cfg.spotId() == 0 && cfg.huntYear() == 0,
        "forgetInMemory clears runtime values");

  cfg.restore(99, 2026, true);
  check(cfg.spotId() == 0 && cfg.huntYear() == 2026 && !cfg.isConfigured(),
        "restore sanitizes invalid spot from corrupt EEPROM");
}

void testCommandHandler() {
  SpotConfig cfg;
  RecordingHost host;
  SpotCommandHandler handler(cfg, host);

  handler.handleLine("  getConfig  ", 13);
  check(host.lines.size() == 1 && host.lines[0] == "CONFIG:0,0",
        "getConfig prints initial state");

  host.lines.clear();
  handler.handleLine("setYear: 2026", 13);
  check(cfg.huntYear() == 2026, "setYear updates config");
  check(host.lines.size() == 3 && host.lines[0] == "OK: huntYear = 2026" &&
            host.lines[1] == "CONFIG:0,2026" &&
            host.lines[2] == "OK: Config saved to EEPROM.",
        "setYear emits exact expected lines");
  check(host.savedEvents.size() == 1 && host.savedEvents[0] == "2026:0",
        "setYear notifies onConfigSaved");

  host.lines.clear();
  handler.handleLine("setSpot:64", 10);
  check(cfg.spotId() == 64 && cfg.isConfigured(), "setSpot updates config");
  check(host.lines.size() == 3 && host.lines[1] == "CONFIG:64,2026",
        "setSpot prints updated config");

  host.lines.clear();
  handler.handleLine("setSpot:99", 10);
  check(host.lines.size() == 1 && host.lines[0] == "ERROR: spot must be 1-64",
        "invalid spot rejected");

  host.lines.clear();
  handler.handleLine("test:hello", 10);
  check(host.lines.size() == 1 && host.lines[0] == "EXTRA",
        "extra command hook takes priority");

  host.lines.clear();
  host.persistOk = false;
  handler.handleLine("setSpot:1", 9);
  check(host.lines.size() == 2 &&
            host.lines[1] == "ERROR: EEPROM commit failed.",
        "reports EEPROM commit failure");
}

void testFeedbackMux() {
  SpotFeedbackMux mux;
  RecordingFeedback a;
  RecordingFeedback b;
  check(!mux.add(nullptr), "rejects null sink");
  check(!mux.add(&mux), "rejects self");
  check(mux.add(&a) && mux.add(&b), "adds two distinct sinks");
  check(!mux.add(&a), "rejects duplicate sink");
  check(mux.count() == 2, "reports sink count");

  mux.onBoot();
  mux.onReady(true);
  mux.onReaderFault();
  mux.onBleStateChanged(BleState::kAdvertising);
  mux.onConfigSaved(2026, 3);
  mux.onWandDetected();
  mux.onOutcome(SpotOutcome::kCollected);
  mux.onUnconfiguredTap();
  mux.onUnsupportedTag();
  mux.tick(1234);

  check(a.events == b.events && a.events.size() == 9,
        "both sinks received all 9 feedback events in order");
  check(a.lastTick == 1234 && b.lastTick == 1234,
        "tick forwards timestamp to all sinks");
}

}  // namespace

int main() {
  testSpotConfig();
  testCommandHandler();
  testFeedbackMux();
  if (failures != 0) {
    fprintf(stderr, "%d native spot box module test(s) failed.\n", failures);
    return 1;
  }
  puts("native spot box module tests passed");
  return 0;
}
