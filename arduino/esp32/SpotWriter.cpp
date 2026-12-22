#include "SpotWriter.h"

#include <string.h>

namespace {

constexpr uint8_t kCapabilityPage = 3;
constexpr uint8_t kFirstUserPage = 4;
constexpr uint8_t kNullTlv = 0x00;
constexpr uint8_t kNdefTlv = 0x03;
constexpr uint8_t kTerminatorTlv = 0xFE;

bool hasSpot(const WandNdefCodec::LedgerRead& ledger, uint16_t year,
             uint8_t spotId) {
  for (size_t index = 0; index < ledger.huntCount; ++index) {
    if (ledger.hunts[index].year == year) {
      return ((ledger.hunts[index].mask >> (spotId - 1)) & 1) != 0;
    }
  }
  return false;
}

}  // namespace

SpotOutcome SpotWriter::collect(TagPages& tag, const uint8_t* uid,
                                size_t uidLength, uint16_t year,
                                uint8_t spotId) {
  using namespace WandNdefCodec;
  if (uidLength == 0 || uidLength > kMaxUidBytes || spotId < 1 || spotId > 64) {
    return SpotOutcome::kNotSetUp;
  }

  const bool unconfirmed = isUnconfirmed(uid, uidLength);
  ReadResult read = readMessage(tag);
  if (read == ReadResult::kFailed) return SpotOutcome::kTryAgain;
  bool readable = read == ReadResult::kOk && parseMessage();

  if (unconfirmed && !readThrough(tag, imageLength_)) {
    return SpotOutcome::kTryAgain;
  }
  // A half-written message can still parse, so compare pages as well.
  if (unconfirmed && (!readable || isPartlyWritten())) {
    if (!writeImage(tag)) return SpotOutcome::kTryAgain;
    read = readMessage(tag);
    if (read == ReadResult::kFailed) return SpotOutcome::kTryAgain;
    readable = read == ReadResult::kOk && parseMessage();
  }
  if (!readable || inspect(&message_, &ledger_) != kOk ||
      ledger_.metadataStatus != kMetadataStatusValid) {
    return SpotOutcome::kNotSetUp;
  }

  if (hasSpot(ledger_, year, spotId)) {
    if (!unconfirmed) return SpotOutcome::kAlreadyCollected;
    // The write is complete, but nobody has been told yet.
    unconfirmedUidLength_ = 0;
    return SpotOutcome::kCollected;
  }

  size_t plannedLength = 0;
  const Status status = planSpotWrite(
      tag_ + messageOffset_, messageLength_, year, spotId, parseStorage_,
      sizeof(parseStorage_), planStorage_, sizeof(planStorage_), planned_,
      sizeof(planned_), &plannedLength, nullptr);
  if (status == kOverflow || status == kTooManyRecords) {
    return SpotOutcome::kNoRoom;
  }
  if (status != kOk) return SpotOutcome::kNotSetUp;

  unconfirmedUidLength_ = 0;
  if (!buildImage(planned_, plannedLength)) return SpotOutcome::kNoRoom;
  if (!readThrough(tag, imageLength_)) return SpotOutcome::kTryAgain;
  memcpy(original_, tag_, imageLength_);
  memcpy(unconfirmedUid_, uid, uidLength);
  unconfirmedUidLength_ = uidLength;
  if (!writeImage(tag)) return SpotOutcome::kTryAgain;
  unconfirmedUidLength_ = 0;
  return SpotOutcome::kCollected;
}

bool SpotWriter::isUnconfirmed(const uint8_t* uid, size_t uidLength) const {
  return uidLength == unconfirmedUidLength_ &&
         memcmp(uid, unconfirmedUid_, uidLength) == 0;
}

bool SpotWriter::isPartlyWritten() const {
  for (size_t offset = 0; offset < imageLength_; offset += 4) {
    if (memcmp(tag_ + offset, original_ + offset, 4) != 0 &&
        memcmp(tag_ + offset, image_ + offset, 4) != 0) {
      return false;
    }
  }
  return true;
}

bool SpotWriter::readThrough(TagPages& tag, size_t length) {
  if (length > capacity_) return false;
  while (tagLength_ < length) {
    const uint8_t page = static_cast<uint8_t>(kFirstUserPage + tagLength_ / 4);
    if (!tag.read(page, tag_ + tagLength_)) return false;
    tagLength_ += 16;
    if (tagLength_ > capacity_) tagLength_ = capacity_;
  }
  return true;
}

SpotWriter::ReadResult SpotWriter::readMessage(TagPages& tag) {
  uint8_t capability[16];
  if (!tag.read(kCapabilityPage, capability)) return ReadResult::kFailed;
  tagLength_ = 0;
  capacity_ = static_cast<size_t>(capability[2]) * 8;
  if (capacity_ > kMaxBytes) return ReadResult::kNoMessage;

  size_t offset = 0;
  while (offset < capacity_) {
    if (!readThrough(tag, offset + 1)) return ReadResult::kFailed;
    const uint8_t type = tag_[offset];
    if (type == kNullTlv) {
      ++offset;
      continue;
    }
    if (type == kTerminatorTlv || offset + 2 > capacity_) break;
    if (!readThrough(tag, offset + 2)) return ReadResult::kFailed;

    size_t headerLength = 2;
    size_t length = tag_[offset + 1];
    if (length == 0xFF) {
      headerLength = 4;
      if (offset + headerLength > capacity_) break;
      if (!readThrough(tag, offset + headerLength)) return ReadResult::kFailed;
      length = (static_cast<size_t>(tag_[offset + 2]) << 8) | tag_[offset + 3];
    }
    const size_t end = offset + headerLength + length;
    if (end > capacity_) break;
    if (type == kNdefTlv) {
      if (!readThrough(tag, end)) return ReadResult::kFailed;
      tlvOffset_ = offset;
      messageOffset_ = offset + headerLength;
      messageLength_ = length;
      return ReadResult::kOk;
    }
    offset = end;
  }
  return ReadResult::kNoMessage;
}

bool SpotWriter::parseMessage() {
  WandNdefCodec::initMessage(&message_, parseStorage_, sizeof(parseStorage_));
  return WandNdefCodec::parse(tag_ + messageOffset_, messageLength_,
                              &message_) == WandNdefCodec::kOk;
}

bool SpotWriter::buildImage(const uint8_t* message, size_t messageLength) {
  const size_t headerLength = messageLength < 0xFF ? 2 : 4;
  const size_t usedLength = tlvOffset_ + headerLength + messageLength + 1;
  const size_t length = (usedLength + 3) & ~static_cast<size_t>(3);
  if (length > capacity_) return false;

  memset(image_, 0, sizeof(image_));
  memcpy(image_, tag_, tlvOffset_);
  uint8_t* tlv = image_ + tlvOffset_;
  tlv[0] = kNdefTlv;
  if (headerLength == 2) {
    tlv[1] = static_cast<uint8_t>(messageLength);
  } else {
    tlv[1] = 0xFF;
    tlv[2] = static_cast<uint8_t>(messageLength >> 8);
    tlv[3] = static_cast<uint8_t>(messageLength & 0xFF);
  }
  memcpy(tlv + headerLength, message, messageLength);
  tlv[headerLength + messageLength] = kTerminatorTlv;
  imageLength_ = length;
  return true;
}

bool SpotWriter::writeImage(TagPages& tag) {
  if (!readThrough(tag, imageLength_)) return false;
  for (size_t offset = imageLength_; offset > 0;) {
    offset -= 4;
    if (memcmp(tag_ + offset, image_ + offset, 4) == 0) continue;
    const uint8_t page = static_cast<uint8_t>(kFirstUserPage + offset / 4);
    if (!tag.write(page, image_ + offset)) return false;
  }
  tagLength_ = 0;
  return readThrough(tag, imageLength_) &&
         memcmp(tag_, image_, imageLength_) == 0;
}
