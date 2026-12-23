#ifndef SPOT_FEEDBACK_H
#define SPOT_FEEDBACK_H

#include <stddef.h>
#include <stdint.h>

#include "SpotWriter.h"

enum class BleState {
  kIdle,
  kAdvertising,
  kConnected,
};

// Non-blocking audio/visual feedback interface for a spot box.
//
// Implementations (status LED, RGB ring, piezo buzzer, sound player, etc.)
// should never call delay() inside callbacks or tick(); instead, record the
// active cue and drive timed patterns from tick(nowMs).
class SpotFeedback {
 public:
  virtual ~SpotFeedback() = default;

  virtual void onBoot() {}
  virtual void onReady(bool /*configured*/) {}
  virtual void onReaderFault() {}
  virtual void onBleStateChanged(BleState /*state*/) {}
  virtual void onConfigSaved(uint16_t /*year*/, uint8_t /*spotId*/) {}
  virtual void onWandDetected() {}
  virtual void onOutcome(SpotOutcome /*outcome*/) {}
  virtual void onUnconfiguredTap() {}
  virtual void onUnsupportedTag() {}
  virtual void tick(uint32_t /*nowMs*/) {}
};

// Fans out feedback events to multiple independent sinks (for example, an LED
// driver and a buzzer driver) with zero heap allocation.
class SpotFeedbackMux : public SpotFeedback {
 public:
  static constexpr size_t kMaxSinks = 4;

  bool add(SpotFeedback* sink) {
    if (sink == nullptr || sink == this || count_ >= kMaxSinks) return false;
    for (size_t i = 0; i < count_; ++i) {
      if (sinks_[i] == sink) return false;
    }
    sinks_[count_++] = sink;
    return true;
  }

  size_t count() const { return count_; }

  void onBoot() override {
    for (size_t i = 0; i < count_; ++i) sinks_[i]->onBoot();
  }
  void onReady(bool configured) override {
    for (size_t i = 0; i < count_; ++i) sinks_[i]->onReady(configured);
  }
  void onReaderFault() override {
    for (size_t i = 0; i < count_; ++i) sinks_[i]->onReaderFault();
  }
  void onBleStateChanged(BleState state) override {
    for (size_t i = 0; i < count_; ++i) sinks_[i]->onBleStateChanged(state);
  }
  void onConfigSaved(uint16_t year, uint8_t spotId) override {
    for (size_t i = 0; i < count_; ++i) sinks_[i]->onConfigSaved(year, spotId);
  }
  void onWandDetected() override {
    for (size_t i = 0; i < count_; ++i) sinks_[i]->onWandDetected();
  }
  void onOutcome(SpotOutcome outcome) override {
    for (size_t i = 0; i < count_; ++i) sinks_[i]->onOutcome(outcome);
  }
  void onUnconfiguredTap() override {
    for (size_t i = 0; i < count_; ++i) sinks_[i]->onUnconfiguredTap();
  }
  void onUnsupportedTag() override {
    for (size_t i = 0; i < count_; ++i) sinks_[i]->onUnsupportedTag();
  }
  void tick(uint32_t nowMs) override {
    for (size_t i = 0; i < count_; ++i) sinks_[i]->tick(nowMs);
  }

 private:
  SpotFeedback* sinks_[kMaxSinks] = {nullptr};
  size_t count_ = 0;
};

#endif
