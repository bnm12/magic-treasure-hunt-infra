#include <stdio.h>
#include <string.h>

#include <string>
#include <vector>

#include "../LineBuffer.h"

namespace {

int failures = 0;

void check(bool condition, const std::string& message) {
  if (!condition) {
    ++failures;
    fprintf(stderr, "FAIL: %s\n", message.c_str());
  }
}

struct Event {
  LineBuffer::Status status;
  std::string line;
};

std::vector<Event> feedAll(LineBuffer& buffer, const std::string& chunk) {
  std::vector<Event> events;
  size_t consumed = 0;
  while (consumed < chunk.size()) {
    const LineBuffer::Status status =
        buffer.feed(chunk.data(), chunk.size(), &consumed);
    if (status == LineBuffer::Status::kLine) {
      events.push_back({status, std::string(buffer.line(), buffer.lineLength())});
    } else if (status == LineBuffer::Status::kTooLong) {
      events.push_back({status, ""});
    }
  }
  return events;
}

void testPartialLine() {
  LineBuffer buffer;
  check(feedAll(buffer, "setSp").empty(), "partial line produces no event");
  check(feedAll(buffer, "ot: 5").empty(), "second partial chunk produces no event");
  const auto events = feedAll(buffer, "\n");
  check(events.size() == 1 && events[0].status == LineBuffer::Status::kLine &&
            events[0].line == "setSpot: 5",
        "newline finishes assembled partial line");
}

void testTwoLinesInOneChunk() {
  LineBuffer buffer;
  const auto events = feedAll(buffer, "getConfig\nsetSpot: 5\npartial");
  check(events.size() == 2, "two complete lines emitted from one chunk");
  check(events.size() >= 1 && events[0].line == "getConfig", "first line matches");
  check(events.size() >= 2 && events[1].line == "setSpot: 5", "second line matches");

  const auto rest = feedAll(buffer, "Line\n");
  check(rest.size() == 1 && rest[0].line == "partialLine",
        "trailing partial line completes on next chunk");
}

void testCrLf() {
  LineBuffer buffer;
  const auto single = feedAll(buffer, "getConfig\r\n");
  check(single.size() == 1 && single[0].line == "getConfig",
        "CRLF strips trailing CR");

  check(feedAll(buffer, "setYear: 2026\r").empty(),
        "CR at chunk boundary waits for LF");
  const auto split = feedAll(buffer, "\n");
  check(split.size() == 1 && split[0].line == "setYear: 2026",
        "split CRLF strips trailing CR");

  const std::string maxLine(LineBuffer::kMaxLineLength, 'x');
  const auto exact = feedAll(buffer, maxLine + "\r\n");
  check(exact.size() == 1 && exact[0].status == LineBuffer::Status::kLine &&
            exact[0].line == maxLine,
        "exact max-length line with CRLF is accepted");
}

void testOverlongAndRecovery() {
  LineBuffer buffer;
  const std::string overlong(LineBuffer::kMaxLineLength + 40, 'a');
  const auto first = feedAll(buffer, overlong);
  check(first.size() == 1 && first[0].status == LineBuffer::Status::kTooLong,
        "overlong line reports kTooLong once");

  const auto more = feedAll(buffer, std::string(100, 'b'));
  check(more.empty(), "continued bytes of overlong line do not repeat error");

  const auto recovered = feedAll(buffer, "ccc\ngetConfig\n");
  check(recovered.size() == 1 &&
            recovered[0].status == LineBuffer::Status::kLine &&
            recovered[0].line == "getConfig",
        "recovers cleanly after terminating newline");

  const auto singleChunk =
      feedAll(buffer, std::string(LineBuffer::kMaxLineLength + 1, 'z') +
                          "\nsetSpot: 7\n");
  check(singleChunk.size() == 2 &&
            singleChunk[0].status == LineBuffer::Status::kTooLong &&
            singleChunk[1].status == LineBuffer::Status::kLine &&
            singleChunk[1].line == "setSpot: 7",
        "overlong line and following valid line in one chunk both handled");
}

void testEmptyLines() {
  LineBuffer buffer;
  const auto events = feedAll(buffer, "\n\r\ngetConfig\n\n");
  check(events.size() == 4, "empty lines emit kLine events");
  check(events.size() == 4 && events[0].line.empty() && events[1].line.empty() &&
            events[2].line == "getConfig" && events[3].line.empty(),
        "empty LF and CRLF lines preserve order around non-empty lines");
}

void testStrictUintParsing() {
  uint32_t value = 0;
  check(parseStrictUint("12", 2, 1, 64, &value) && value == 12,
        "parses valid spot");
  check(parseStrictUint("  2026\t", 7, 2000, 2100, &value) && value == 2026,
        "trims surrounding whitespace");
  check(!parseStrictUint("12abc", 5, 1, 64, &value),
        "rejects trailing letters");
  check(!parseStrictUint("12 3", 4, 1, 64, &value),
        "rejects internal whitespace");
  check(!parseStrictUint("-5", 2, 1, 64, &value),
        "rejects negative sign");
  check(!parseStrictUint("+5", 2, 1, 64, &value),
        "rejects plus sign");
  check(!parseStrictUint("   ", 3, 1, 64, &value),
        "rejects blank input");
  check(!parseStrictUint("0", 1, 1, 64, &value),
        "rejects below min");
  check(!parseStrictUint("65", 2, 1, 64, &value),
        "rejects above max");
  check(!parseStrictUint("99999999999999999999", 20, 1, 64, &value),
        "rejects overflowing integer");
}

}  // namespace

int main() {
  testPartialLine();
  testTwoLinesInOneChunk();
  testCrLf();
  testOverlongAndRecovery();
  testEmptyLines();
  testStrictUintParsing();
  if (failures != 0) {
    fprintf(stderr, "%d native line buffer test(s) failed.\n", failures);
    return 1;
  }
  puts("native line buffer tests passed");
  return 0;
}
