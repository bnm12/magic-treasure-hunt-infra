#ifndef LINE_BUFFER_H
#define LINE_BUFFER_H

#include <stddef.h>
#include <stdint.h>

// Assembles newline-delimited lines from arbitrary byte chunks with a fixed
// maximum length. Overlong lines are discarded up to their terminating '\n'
// and reported once via Status::kTooLong.
class LineBuffer {
 public:
  static constexpr size_t kMaxLineLength = 128;

  enum class Status { kNone, kLine, kTooLong };

  // Processes bytes starting at data[*consumed] up to data[length - 1].
  // Stops as soon as a complete line or overflow error is produced, updating
  // *consumed to the next unread offset.
  Status feed(const char* data, size_t length, size_t* consumed) {
    if (data == nullptr || consumed == nullptr) return Status::kNone;

    while (*consumed < length) {
      const char c = data[*consumed];
      ++(*consumed);

      if (discarding_) {
        if (c == '\n') {
          discarding_ = false;
        }
        continue;
      }

      if (c == '\n') {
        pendingCr_ = false;
        buffer_[length_] = '\0';
        lineLength_ = length_;
        length_ = 0;
        return Status::kLine;
      }

      if (pendingCr_) {
        pendingCr_ = false;
        if (!append('\r')) {
          return startDiscard();
        }
      }

      if (c == '\r') {
        pendingCr_ = true;
        continue;
      }

      if (!append(c)) {
        return startDiscard();
      }
    }
    return Status::kNone;
  }

  // Discards the current line after an upstream buffer drop; returns true only
  // when entering discard mode so the caller reports the error once.
  bool markOverflow() {
    if (discarding_) return false;
    startDiscard();
    return true;
  }

  const char* line() const { return buffer_; }
  size_t lineLength() const { return lineLength_; }

  void reset() {
    length_ = 0;
    lineLength_ = 0;
    discarding_ = false;
    pendingCr_ = false;
    buffer_[0] = '\0';
  }

 private:
  bool append(char c) {
    if (length_ >= kMaxLineLength) return false;
    buffer_[length_++] = c;
    return true;
  }

  Status startDiscard() {
    length_ = 0;
    lineLength_ = 0;
    pendingCr_ = false;
    discarding_ = true;
    buffer_[0] = '\0';
    return Status::kTooLong;
  }

  char buffer_[kMaxLineLength + 1] = {0};
  size_t length_ = 0;
  size_t lineLength_ = 0;
  bool discarding_ = false;
  bool pendingCr_ = false;
};

inline bool parseStrictUint(const char* text, size_t length,
                            uint32_t minValue, uint32_t maxValue,
                            uint32_t* out) {
  if (text == nullptr || out == nullptr) return false;

  size_t start = 0;
  while (start < length && (text[start] == ' ' || text[start] == '\t')) {
    ++start;
  }
  size_t end = length;
  while (end > start && (text[end - 1] == ' ' || text[end - 1] == '\t')) {
    --end;
  }
  if (start == end) return false;

  uint32_t value = 0;
  for (size_t i = start; i < end; ++i) {
    const char c = text[i];
    if (c < '0' || c > '9') return false;
    const uint32_t digit = static_cast<uint32_t>(c - '0');
    if (value > (maxValue - digit) / 10) return false;
    value = value * 10 + digit;
  }
  if (value < minValue || value > maxValue) return false;
  *out = value;
  return true;
}

#endif
