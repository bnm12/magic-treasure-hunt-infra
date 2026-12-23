#ifndef SPOT_EEPROM_STORE_H
#define SPOT_EEPROM_STORE_H

#include <EEPROM.h>

#include "SpotConfig.h"

// Persists SpotConfig in ESP32 EEPROM using the existing 4-byte layout:
//   [0] spotId (uint8_t)
//   [1..2] huntYear (big-endian uint16_t)
//   [3] magic (0x42)
class SpotEepromStore {
 public:
  bool load(SpotConfig& config) {
    EEPROM.begin(kEepromSize);
    if (EEPROM.read(kAddrMagic) != kMagic) {
      config.restore(0, 0, false);
      return false;
    }
    const uint8_t spot = EEPROM.read(kAddrSpotId);
    const uint16_t year =
        static_cast<uint16_t>(static_cast<uint16_t>(EEPROM.read(kAddrHuntYear)) << 8 |
                              EEPROM.read(kAddrHuntYear + 1));
    config.restore(spot, year, true);
    return true;
  }

  bool save(SpotConfig& config, bool changed) {
    if (!changed && config.persisted()) return true;
    EEPROM.write(kAddrSpotId, config.spotId());
    EEPROM.write(kAddrHuntYear, static_cast<uint8_t>(config.huntYear() >> 8));
    EEPROM.write(kAddrHuntYear + 1, static_cast<uint8_t>(config.huntYear() & 0xFF));
    EEPROM.write(kAddrMagic, kMagic);
    if (!EEPROM.commit()) return false;
    config.markPersisted();
    return true;
  }

 private:
  static constexpr size_t kEepromSize = 512;
  static constexpr uint8_t kMagic = 0x42;
  static constexpr int kAddrSpotId = 0;
  static constexpr int kAddrHuntYear = 1;
  static constexpr int kAddrMagic = 3;
};

#endif
