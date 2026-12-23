#ifndef STATUS_LED_FEEDBACK_H
#define STATUS_LED_FEEDBACK_H

#include <Arduino.h>

#include "SpotFeedback.h"

// Drives the onboard status LED for reader faults (solid/blinking when the
// PN532 is missing, off when ready). Kept non-blocking via tick(nowMs).
class StatusLedFeedback : public SpotFeedback {
 public:
  StatusLedFeedback(uint8_t pin, uint8_t onLevel, uint8_t offLevel,
                    uint32_t faultBlinkMs = 1000)
      : pin_(pin),
        onLevel_(onLevel),
        offLevel_(offLevel),
        faultBlinkMs_(faultBlinkMs) {}

  void begin() {
    pinMode(pin_, OUTPUT);
    setLed(false);
  }

  void onReady(bool /*configured*/) override {
    fault_ = false;
    setLed(false);
  }

  void onReaderFault() override {
    fault_ = true;
    lastToggleAt_ = millis();
    setLed(true);
  }

  void tick(uint32_t nowMs) override {
    if (!fault_) return;
    if (nowMs - lastToggleAt_ >= faultBlinkMs_) {
      lastToggleAt_ = nowMs;
      setLed(!ledOn_);
    }
  }

 private:
  void setLed(bool on) {
    ledOn_ = on;
    digitalWrite(pin_, on ? onLevel_ : offLevel_);
  }

  uint8_t pin_;
  uint8_t onLevel_;
  uint8_t offLevel_;
  uint32_t faultBlinkMs_;
  bool fault_ = false;
  bool ledOn_ = false;
  uint32_t lastToggleAt_ = 0;
};

#endif
