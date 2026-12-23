#ifndef SPOT_CONFIG_H
#define SPOT_CONFIG_H

#include <stdint.h>

// Portable configuration state for one spot box. Zero means unconfigured; an
// unconfigured box must never write to a wand.
class SpotConfig {
 public:
  static constexpr uint8_t kMinSpotId = 1;
  static constexpr uint8_t kMaxSpotId = 64;
  static constexpr uint16_t kMinHuntYear = 2000;
  static constexpr uint16_t kMaxHuntYear = 2100;

  uint8_t spotId() const { return spotId_; }
  uint16_t huntYear() const { return huntYear_; }
  bool persisted() const { return persisted_; }

  bool isConfigured() const {
    return isValidSpot(spotId_) && isValidYear(huntYear_);
  }

  static bool isValidSpot(uint32_t value) {
    return value >= kMinSpotId && value <= kMaxSpotId;
  }

  static bool isValidYear(uint32_t value) {
    return value >= kMinHuntYear && value <= kMaxHuntYear;
  }

  // Returns true when the in-memory value changed.
  bool setSpot(uint8_t spot) {
    if (!isValidSpot(spot)) return false;
    const bool changed = (spotId_ != spot);
    spotId_ = spot;
    return changed;
  }

  // Returns true when the in-memory value changed.
  bool setYear(uint16_t year) {
    if (!isValidYear(year)) return false;
    const bool changed = (huntYear_ != year);
    huntYear_ = year;
    return changed;
  }

  void restore(uint8_t spot, uint16_t year, bool persisted) {
    spotId_ = isValidSpot(spot) ? spot : 0;
    huntYear_ = isValidYear(year) ? year : 0;
    persisted_ = persisted;
  }

  void markPersisted() { persisted_ = true; }

  // Clears in-memory settings without erasing EEPROM (used by the test rig).
  void forgetInMemory() {
    spotId_ = 0;
    huntYear_ = 0;
  }

 private:
  uint8_t spotId_ = 0;
  uint16_t huntYear_ = 0;
  bool persisted_ = false;
};

#endif
