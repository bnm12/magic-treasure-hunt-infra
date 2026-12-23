// Test helper for the automated hardware test rig.
//
// A D1 Mini (ESP8266) with an RC522 reader. It reads and writes the test tag so
// tools/rig can prepare a wand and check what the spot box wrote. Its reader is
// only on while it carries out a command, so it does not disturb the spot box.
//
// D1 Mini -> RC522:  D2 -> SDA/SS, D5 -> SCK, D7 -> MOSI, D6 -> MISO,
//                    D1 -> RST, 3V3 -> 3.3V (never 5V), G -> GND
// A v4 board is labelled with GPIO numbers instead: 4 -> SDA/SS, 14 -> SCK,
//                    13 -> MOSI, 12 -> MISO, 5 -> RST
//
// Commands, one per line, each answered by one "OK ..." or "ERR ..." line:
//   hello                       chip ID and reader version
//   uid                         UID of the tag
//   read                        UID, capacity, and the whole user area in hex
//   write <uid> <page> <hex>    writes 1 to 16 whole pages of user memory
//   signal <count>              how many of <count> fresh reads succeeded

#include <MFRC522.h>
#include <SPI.h>

constexpr uint8_t kSelectPin = D2;
constexpr uint8_t kResetPin = D1;
constexpr uint8_t kFirstUserPage = 4;
constexpr size_t kMaxWriteBytes = 64;

MFRC522 reader(kSelectPin, kResetPin);
char line[192];
size_t lineLength = 0;
bool lineTooLong = false;

// Turns the reader on and selects the tag. The reader goes off with the scope.
class TagSession {
 public:
  TagSession() {
    reader.PCD_AntennaOn();
    delay(10);  // The tag needs a moment of power before it answers.
    for (uint8_t attempt = 0; attempt < 3 && !selected_; ++attempt) {
      uint8_t answer[2];
      uint8_t answerSize = sizeof(answer);
      const bool answered =
          reader.PICC_WakeupA(answer, &answerSize) == MFRC522::STATUS_OK;
      heard_ = heard_ || answered;
      if (!answered || reader.PICC_Select(&reader.uid) != MFRC522::STATUS_OK) {
        continue;
      }
      wrongKind_ = reader.uid.size != 7;
      selected_ = !wrongKind_;
    }
  }
  ~TagSession() {
    reader.PCD_AntennaOff();
    delay(6);  // Let the tag lose power, so the next command starts fresh.
  }
  bool selected() const { return selected_; }

  void printProblem() const {
    if (wrongKind_) {
      Serial.printf("ERR wrong kind of tag: UID has %u bytes, SAK %02x\n",
                    reader.uid.size, reader.uid.sak);
    } else {
      Serial.println(heard_ ? "ERR tag answers but cannot be selected"
                            : "ERR no tag");
    }
  }

  // Reads four pages.
  bool read(uint8_t page, uint8_t out[16]) {
    uint8_t buffer[18];
    uint8_t size = sizeof(buffer);
    if (reader.MIFARE_Read(page, buffer, &size) != MFRC522::STATUS_OK) return false;
    memcpy(out, buffer, 16);
    return true;
  }

  // User memory in bytes, or 0 when this is not a usable NDEF tag. Anything
  // beyond it holds lock bits that can never be undone.
  uint16_t capacity() {
    uint8_t pages[16];
    if (!read(3, pages) || pages[0] != 0xE1) return 0;
    const uint16_t bytes = pages[2] * 8;
    return bytes <= 888 ? bytes : 0;
  }

 private:
  bool selected_ = false;
  bool heard_ = false;
  bool wrongKind_ = false;
};

void printHex(const uint8_t* data, size_t length) {
  static const char kDigits[] = "0123456789abcdef";
  for (size_t i = 0; i < length; ++i) {
    Serial.write(kDigits[data[i] >> 4]);
    Serial.write(kDigits[data[i] & 15]);
  }
}

int hexDigit(char c) {
  if (c >= '0' && c <= '9') return c - '0';
  if (c >= 'a' && c <= 'f') return c - 'a' + 10;
  return -1;
}

// Returns the number of bytes, or 0 when the text is not whole hex bytes.
size_t parseHex(const char* text, uint8_t* out, size_t capacity) {
  const size_t digits = strlen(text);
  if (digits % 2 != 0 || digits / 2 > capacity) return 0;
  for (size_t i = 0; i < digits; i += 2) {
    const int high = hexDigit(text[i]);
    const int low = hexDigit(text[i + 1]);
    if (high < 0 || low < 0) return 0;
    out[i / 2] = static_cast<uint8_t>(high << 4 | low);
  }
  return digits / 2;
}

void hello() {
  Serial.printf("OK hunt-test-helper chip=%06x reader=%02x\n", ESP.getChipId(),
                reader.PCD_ReadRegister(MFRC522::VersionReg));
}

void printTagUid() {
  TagSession tag;
  if (!tag.selected()) {
    tag.printProblem();
    return;
  }
  Serial.print("OK ");
  printHex(reader.uid.uidByte, reader.uid.size);
  Serial.println();
}

void readTag() {
  static uint8_t data[888 + 16];
  TagSession tag;
  if (!tag.selected()) {
    tag.printProblem();
    return;
  }
  const uint16_t capacity = tag.capacity();
  if (capacity == 0) {
    Serial.println("ERR not an NDEF tag");
    return;
  }
  for (uint16_t offset = 0; offset < capacity; offset += 16) {
    if (!tag.read(kFirstUserPage + offset / 4, data + offset)) {
      Serial.println("ERR read failed");
      return;
    }
  }
  Serial.print("OK ");
  printHex(reader.uid.uidByte, reader.uid.size);
  Serial.printf(" %u ", capacity);
  printHex(data, capacity);
  Serial.println();
}

void writeTag(const char* uidText, const char* pageText, const char* dataText) {
  uint8_t uid[7];
  uint8_t data[kMaxWriteBytes];
  if (uidText == nullptr || pageText == nullptr || dataText == nullptr ||
      parseHex(uidText, uid, sizeof(uid)) != sizeof(uid)) {
    Serial.println("ERR usage: write <uid> <page> <hex>");
    return;
  }
  const int firstPage = atoi(pageText);
  const size_t length = parseHex(dataText, data, sizeof(data));
  if (length == 0 || length % 4 != 0) {
    Serial.println("ERR data must be 1 to 16 whole pages");
    return;
  }

  TagSession tag;
  if (!tag.selected()) {
    tag.printProblem();
    return;
  }
  if (memcmp(uid, reader.uid.uidByte, sizeof(uid)) != 0) {
    Serial.println("ERR another tag is present");
    return;
  }
  const int endPage = kFirstUserPage + tag.capacity() / 4;
  if (firstPage < kFirstUserPage || firstPage + int(length / 4) > endPage) {
    Serial.println("ERR outside user memory");
    return;
  }
  for (size_t offset = 0; offset < length; offset += 4) {
    if (reader.MIFARE_Ultralight_Write(firstPage + offset / 4, data + offset, 4) !=
        MFRC522::STATUS_OK) {
      Serial.println("ERR write failed");
      return;
    }
  }
  Serial.println("OK written");
}

void measureSignal(const char* countText) {
  const int count = countText == nullptr ? 0 : atoi(countText);
  if (count < 1 || count > 200) {
    Serial.println("ERR count must be 1 to 200");
    return;
  }
  int good = 0;
  for (int i = 0; i < count; ++i) {
    TagSession tag;
    uint8_t pages[16];
    if (tag.selected() && tag.read(kFirstUserPage, pages)) ++good;
    yield();
  }
  Serial.printf("OK %d/%d\n", good, count);
}

void runCommand(char* text) {
  const char* command = strtok(text, " ");
  if (command == nullptr) return;
  if (strcmp(command, "hello") == 0) {
    hello();
  } else if (strcmp(command, "uid") == 0) {
    printTagUid();
  } else if (strcmp(command, "read") == 0) {
    readTag();
  } else if (strcmp(command, "write") == 0) {
    const char* uid = strtok(nullptr, " ");
    const char* page = strtok(nullptr, " ");
    writeTag(uid, page, strtok(nullptr, " "));
  } else if (strcmp(command, "signal") == 0) {
    measureSignal(strtok(nullptr, " "));
  } else {
    Serial.println("ERR unknown command");
  }
}

void setup() {
  Serial.setRxBufferSize(512);
  Serial.begin(115200);
  SPI.begin();
  reader.PCD_Init();
  reader.PCD_SetAntennaGain(MFRC522::RxGain_max);
  reader.PCD_WriteRegister(MFRC522::CWGsPReg, 0x3F);  // Maximum TX driver conductance.
  reader.PCD_AntennaOff();
}

void loop() {
  while (Serial.available() > 0) {
    const char c = static_cast<char>(Serial.read());
    if (c == '\r') continue;
    if (c != '\n') {
      if (lineLength + 1 < sizeof(line)) {
        line[lineLength++] = c;
      } else {
        lineTooLong = true;
      }
      continue;
    }
    line[lineLength] = '\0';
    lineLength = 0;
    if (lineTooLong) {
      lineTooLong = false;
      Serial.println("ERR line too long");
    } else {
      runCommand(line);
    }
  }
}
