#ifndef SPOT_WRITER_H
#define SPOT_WRITER_H

#include <stddef.h>
#include <stdint.h>
#include <string.h>

#include "WandNdefCodec.h"

// Page access to the NFC Forum Type 2 tag currently in the field.
class TagPages {
 public:
  // 28 pages = 112 B, the largest FAST_READ that fits in ESP32's 128 B Wire
  // buffer alongside PN532's 11-byte I2C frame overhead.
  static constexpr uint8_t kMaxFastReadPages = 28;

  virtual ~TagPages() = default;
  // Reads four consecutive pages, as the Type 2 READ command does.
  virtual bool read(uint8_t firstPage, uint8_t out[16]) = 0;
  // Reads between 1 and pageCount consecutive pages into `out` (at least
  // pageCount * 4 bytes). Returns the number of pages read, or 0 on failure.
  virtual uint8_t readRange(uint8_t firstPage, uint8_t pageCount,
                            uint8_t* out) {
    if (pageCount == 0) return 0;
    uint8_t buf[16];
    if (!read(firstPage, buf)) return 0;
    const uint8_t pages = pageCount < 4 ? pageCount : 4;
    memcpy(out, buf, static_cast<size_t>(pages) * 4);
    return pages;
  }
  // Returns true only when the tag acknowledged the write.
  virtual bool write(uint8_t page, const uint8_t data[4]) = 0;
};

enum class SpotOutcome {
  kCollected,
  kAlreadyCollected,
  kTryAgain,  // The wand moved away or the write could not be confirmed.
  kNotSetUp,  // No readable message, or no single valid metadata record.
  kNoRoom,    // The wand has no space for this hunt year.
};

// Collects one spot on the wand in the field.
//
// A wand can be lifted at any moment, so this writes only pages that change,
// starting at the end of the message and finishing with its length. If a write
// is still cut short, the same wand is completed on its next tap.
class SpotWriter {
 public:
  SpotOutcome collect(TagPages& tag, const uint8_t* uid, size_t uidLength,
                      uint16_t year, uint8_t spotId);

 private:
  static constexpr size_t kMaxBytes = WandNdefCodec::kMaxMessageBytes;
  static constexpr size_t kMaxUidBytes = 10;

  enum class ReadResult { kOk, kNoMessage, kFailed };

  ReadResult readMessage(TagPages& tag);
  bool readThrough(TagPages& tag, size_t length);
  bool parseMessage();
  bool buildImage(const uint8_t* message, size_t messageLength);
  bool writeImage(TagPages& tag);
  bool isUnconfirmed(const uint8_t* uid, size_t uidLength) const;
  // True when every page holds either its original or its intended contents.
  bool isPartlyWritten() const;

  // Tag user area, as far as it has been read.
  uint8_t tag_[kMaxBytes + 16];
  size_t tagLength_ = 0;
  size_t capacity_ = 0;
  size_t tlvOffset_ = 0;
  size_t messageOffset_ = 0;
  size_t messageLength_ = 0;

  // The user area we want and what it replaces. Kept after an unconfirmed
  // write to finish it later.
  uint8_t image_[kMaxBytes];
  uint8_t original_[kMaxBytes];
  size_t imageLength_ = 0;
  uint8_t unconfirmedUid_[kMaxUidBytes];
  size_t unconfirmedUidLength_ = 0;

  // Work areas, kept off the small ESP32 task stack.
  uint8_t parseStorage_[kMaxBytes];
  uint8_t planStorage_[kMaxBytes];
  uint8_t planned_[kMaxBytes];
  WandNdefCodec::Message message_;
  WandNdefCodec::LedgerRead ledger_;
};

#endif
