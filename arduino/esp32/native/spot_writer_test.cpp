#include <stdio.h>
#include <string.h>

#include <string>
#include <vector>

#include "../SpotWriter.h"

using Bytes = std::vector<uint8_t>;

namespace {

int failures = 0;

void check(bool condition, const std::string& message) {
  if (!condition) {
    ++failures;
    fprintf(stderr, "FAIL: %s\n", message.c_str());
  }
}

constexpr uint8_t kUid[7] = {4, 1, 2, 3, 4, 5, 6};
constexpr uint8_t kOtherUid[7] = {4, 9, 9, 9, 9, 9, 9};
constexpr size_t kNever = static_cast<size_t>(-1);

// An NTAG216 that can leave the field after a number of page writes.
class FakeTag : public TagPages {
 public:
  explicit FakeTag(const Bytes& userArea, uint8_t capacityUnits = 0x6D) {
    memory[12] = 0xE1;
    memory[13] = 0x10;
    memory[14] = capacityUnits;
    memcpy(memory + 16, userArea.data(), userArea.size());
  }

  bool read(uint8_t firstPage, uint8_t out[16]) override {
    if (writesLeft == 0 || readsLeft == 0) return false;
    if (readsLeft != kNever) --readsLeft;
    ++reads;
    memcpy(out, memory + firstPage * 4, 16);
    return true;
  }

  bool write(uint8_t page, const uint8_t data[4]) override {
    if (writesLeft == 0) return false;
    if (writesLeft != kNever) --writesLeft;
    ++writes;
    memcpy(memory + page * 4, data, 4);
    return true;
  }

  uint8_t readRange(uint8_t firstPage, uint8_t pageCount,
                    uint8_t* out) override {
    if (!fastReadEnabled) {
      return TagPages::readRange(firstPage, pageCount, out);
    }
    if (pageCount == 0 || writesLeft == 0 || readsLeft == 0) return 0;
    if (readsLeft != kNever) --readsLeft;
    ++reads;
    const uint8_t count =
        pageCount > kMaxFastReadPages ? kMaxFastReadPages : pageCount;
    memcpy(out, memory + firstPage * 4, static_cast<size_t>(count) * 4);
    return count;
  }

  Bytes userArea() const { return Bytes(memory + 16, memory + 16 + 872); }

  uint8_t memory[231 * 4 + 16] = {0};
  bool fastReadEnabled = false;
  size_t writesLeft = kNever;  // Zero means the wand is out of the field.
  size_t readsLeft = kNever;
  size_t reads = 0;
  size_t writes = 0;
};

struct TestRecord {
  uint8_t tnf;
  std::string type;
  Bytes payload;
};

Bytes tagData(const std::vector<TestRecord>& records, const Bytes& prefix = {}) {
  Bytes message;
  for (size_t index = 0; index < records.size(); ++index) {
    const TestRecord& record = records[index];
    message.push_back(static_cast<uint8_t>(
        record.tnf | 0x10 | (index == 0 ? 0x80 : 0) |
        (index + 1 == records.size() ? 0x40 : 0)));
    message.push_back(static_cast<uint8_t>(record.type.size()));
    message.push_back(static_cast<uint8_t>(record.payload.size()));
    message.insert(message.end(), record.type.begin(), record.type.end());
    message.insert(message.end(), record.payload.begin(), record.payload.end());
  }
  Bytes data = prefix;
  data.push_back(0x03);
  if (message.size() < 0xFF) {
    data.push_back(static_cast<uint8_t>(message.size()));
  } else {
    data.push_back(0xFF);
    data.push_back(static_cast<uint8_t>(message.size() >> 8));
    data.push_back(static_cast<uint8_t>(message.size() & 0xFF));
  }
  data.insert(data.end(), message.begin(), message.end());
  data.push_back(0xFE);
  return data;
}

const TestRecord kUrl{0x01, "U", {4, 'e', 'x', '.', 'o', 'r', 'g', '/'}};
const TestRecord kMeta{0x04, "x-hunt:meta", {7, 234, 3, 'A', 'd', 'a'}};
const TestRecord kHunt2025{0x04, "x-hunt:2025", {0, 0, 0, 0, 0, 0, 0, 0xFF}};

TestRecord contact(size_t size) {
  return {0x02, "text/vcard", Bytes(size, 'x')};
}

SpotOutcome tap(SpotWriter& writer, FakeTag& tag, uint8_t spotId = 3,
                uint16_t year = 2026, const uint8_t* uid = kUid) {
  return writer.collect(tag, uid, 7, year, spotId);
}

void testCollectsOnce() {
  static SpotWriter writer;
  FakeTag tag(tagData({kUrl, kMeta, kHunt2025}));
  check(tap(writer, tag) == SpotOutcome::kCollected, "first tap collects");
  const Bytes expected = tagData(
      {kUrl, kMeta, kHunt2025,
       {0x04, "x-hunt:2026", {0, 0, 0, 0, 0, 0, 0, 0b100}}});
  check(memcmp(tag.memory + 16, expected.data(), expected.size()) == 0,
        "first tap appends the new year and keeps every other record");

  tag.writes = 0;
  check(tap(writer, tag) == SpotOutcome::kAlreadyCollected,
        "second tap reports an already collected spot");
  check(tag.writes == 0, "an already collected spot writes nothing");

  check(tap(writer, tag, 4) == SpotOutcome::kCollected, "next spot collects");
  check(tag.writes <= 2, "another spot in the same year rewrites only the mask");

  // On a large wand, collecting another spot in the same year should verify
  // only the changed page span rather than re-reading the entire wand.
  FakeTag big(tagData({contact(200), kMeta,
                       {0x04, "x-hunt:2026", {0, 0, 0, 0, 0, 0, 0, 1}}}));
  big.reads = 0;
  big.writes = 0;
  check(tap(writer, big, 2) == SpotOutcome::kCollected,
        "same-year tap on large wand collects");
  check(big.writes <= 2, "same-year tap on large wand writes only mask pages");
  // Initial read of ~250 bytes is ~16 reads (using READ(3) pages 4..6) + 1
  // verification read = ~17 reads total, far fewer than full-wand re-read (~33).
  check(big.reads <= 20, "same-year verification skips unchanged pages");

  // With FAST_READ (up to 28 pages / 112 B per RF exchange), the same 250-byte
  // wand takes only ~4 RF reads total (including verification).
  FakeTag bigFast(tagData({contact(200), kMeta,
                           {0x04, "x-hunt:2026", {0, 0, 0, 0, 0, 0, 0, 1}}}));
  bigFast.fastReadEnabled = true;
  check(tap(writer, bigFast, 2) == SpotOutcome::kCollected,
        "FAST_READ same-year tap on large wand collects");
  check(bigFast.writes <= 2, "FAST_READ same-year writes only mask pages");
  check(bigFast.reads <= 4, "FAST_READ reads large wand in <= 4 exchanges");

  // Typical ~65-byte wand collects in <= 2 RF reads (1 initial + 1 verify).
  FakeTag typicalFast(tagData(
      {kUrl, kMeta, {0x04, "x-hunt:2026", {0, 0, 0, 0, 0, 0, 0, 1}}}));
  typicalFast.fastReadEnabled = true;
  check(tap(writer, typicalFast, 2) == SpotOutcome::kCollected,
        "FAST_READ typical same-year tap collects");
  check(typicalFast.reads <= 2,
        "FAST_READ typical wand collects in <= 2 RF reads");

  // Lift-point recovery also works with FAST_READ enabled.
  FakeTag liftedFast(tagData({kUrl, kMeta, kHunt2025}));
  liftedFast.fastReadEnabled = true;
  liftedFast.writesLeft = 2;
  check(tap(writer, liftedFast, 3) == SpotOutcome::kTryAgain,
        "FAST_READ lifted write asks to try again");
  liftedFast.writesLeft = kNever;
  check(tap(writer, liftedFast, 3) == SpotOutcome::kCollected,
        "FAST_READ interrupted write recovers on next tap");
  check(tap(writer, liftedFast, 3) == SpotOutcome::kAlreadyCollected,
        "FAST_READ recovered wand reports already collected");
}

// Lifts the wand after every possible page write, then taps it again.
void testLiftedWandRecovers(const std::string& name, const Bytes& before) {
  static SpotWriter reference;
  FakeTag complete(before);
  check(tap(reference, complete) == SpotOutcome::kCollected,
        name + ": uninterrupted write");

  for (size_t writes = 1; writes <= complete.writes; ++writes) {
    const std::string at = name + ", lifted after write " +
                           std::to_string(writes) + " of " +
                           std::to_string(complete.writes);
    SpotWriter writer;
    FakeTag tag(before);
    tag.writesLeft = writes;
    check(tap(writer, tag) == SpotOutcome::kTryAgain, at + ": try again");
    tag.writesLeft = kNever;
    check(tap(writer, tag) == SpotOutcome::kCollected, at + ": collected");
    check(tag.userArea() == complete.userArea(), at + ": same final wand");
    check(tap(writer, tag) == SpotOutcome::kAlreadyCollected,
          at + ": settled afterwards");
  }
}

void testLiftedDuringReadWritesNothing() {
  FakeTag probe(tagData({kUrl, kMeta, kHunt2025}));
  for (size_t reads = 0; reads < 5; ++reads) {
    static SpotWriter writer;
    FakeTag tag(tagData({kUrl, kMeta, kHunt2025}));
    tag.readsLeft = reads;
    check(tap(writer, tag) == SpotOutcome::kTryAgain, "lifted during read");
    check(tag.writes == 0 && tag.userArea() == probe.userArea(),
          "a failed read writes nothing");
  }
}

void testRecoveryTouchesOnlyTheInterruptedWand() {
  static SpotWriter writer;
  FakeTag tag(tagData({kUrl, kMeta, kHunt2025}));
  tag.writesLeft = 2;
  check(tap(writer, tag) == SpotOutcome::kTryAgain, "write is interrupted");

  FakeTag damaged(Bytes{0x03, 0x05, 1, 2, 3, 4, 5, 0xFE});
  const Bytes before = damaged.userArea();
  check(tap(writer, damaged, 3, 2026, kOtherUid) == SpotOutcome::kNotSetUp,
        "another unreadable wand is refused");
  check(damaged.userArea() == before, "another wand is left untouched");
}

void testRecoveryKeepsNewerContent() {
  static SpotWriter writer;
  FakeTag tag(tagData({kUrl, kMeta, kHunt2025}));
  tag.writesLeft = 1;
  check(tap(writer, tag) == SpotOutcome::kTryAgain, "write is interrupted");

  FakeTag edited(tagData({contact(20), kMeta, kHunt2025}));
  check(tap(writer, edited) == SpotOutcome::kCollected,
        "a wand rewritten by a phone is collected normally");
  const Bytes expected = tagData(
      {contact(20), kMeta, kHunt2025,
       {0x04, "x-hunt:2026", {0, 0, 0, 0, 0, 0, 0, 0b100}}});
  check(memcmp(edited.memory + 16, expected.data(), expected.size()) == 0,
        "the newer Record 1 survives");
}

void testWandsThatAreNotSetUp() {
  static SpotWriter writer;
  const Bytes cases[] = {
      {0x03, 0x00, 0xFE},             // Factory-new tag.
      Bytes(16, 0),                   // Erased tag.
      tagData({kUrl}),                // No metadata.
      tagData({kUrl, kMeta, kMeta}),  // Ambiguous metadata.
      {0x03, 0xFF, 0x7F, 0xFF, 0xFE}, // Length beyond the tag.
  };
  for (const Bytes& data : cases) {
    FakeTag tag(data);
    check(tap(writer, tag) == SpotOutcome::kNotSetUp, "wand is not set up");
    check(tag.writes == 0, "a wand that is not set up is not written");
  }
}

void testLargeWands() {
  static SpotWriter writer;
  // 230 + 230 bytes ends far beyond page 63, where some drivers stop reading.
  FakeTag large(tagData({contact(230), kMeta, contact(230)}));
  check(tap(writer, large) == SpotOutcome::kCollected, "large wand collects");
  check(tap(writer, large) == SpotOutcome::kAlreadyCollected,
        "large wand reads back");

  FakeTag full(tagData({contact(250), kMeta, contact(250), contact(250),
                        contact(40)}));
  check(tap(writer, full) == SpotOutcome::kNoRoom, "full wand is refused");
  check(full.writes == 0, "a full wand is not written");

  FakeTag small(tagData({kUrl, kMeta}), 6);
  check(tap(writer, small) == SpotOutcome::kNoRoom, "small tag is refused");
  check(small.writes == 0, "a small tag is not written");
}

void testKeepsLeadingTlv() {
  static SpotWriter writer;
  const Bytes lockControl = {0x01, 0x03, 0xA0, 0x0C, 0x34};
  FakeTag tag(tagData({kUrl, kMeta}, lockControl));
  check(tap(writer, tag) == SpotOutcome::kCollected, "leading TLV is accepted");
  check(memcmp(tag.memory + 16, lockControl.data(), lockControl.size()) == 0,
        "leading TLV is kept");
}

}  // namespace

int main() {
  testCollectsOnce();
  testLiftedWandRecovers("new year", tagData({kUrl, kMeta, kHunt2025}));
  testLiftedWandRecovers(
      "same year", tagData({kUrl, kMeta,
                            {0x04, "x-hunt:2026", {0, 0, 0, 0, 0, 0, 0, 1}}}));
  // The message grows past 254 bytes, which moves everything by two bytes.
  testLiftedWandRecovers("longer length field",
                         tagData({contact(185), kMeta, kHunt2025}));
  testLiftedWandRecovers(
      "repair", tagData({kUrl, {0x04, "x-hunt:2026", {1, 2}}, kMeta}));
  testLiftedDuringReadWritesNothing();
  testRecoveryTouchesOnlyTheInterruptedWand();
  testRecoveryKeepsNewerContent();
  testWandsThatAreNotSetUp();
  testLargeWands();
  testKeepsLeadingTlv();
  if (failures != 0) {
    fprintf(stderr, "%d native spot writer test(s) failed.\n", failures);
    return 1;
  }
  puts("native spot writer tests passed");
  return 0;
}
