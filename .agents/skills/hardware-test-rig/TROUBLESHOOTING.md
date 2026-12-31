# Hardware test rig troubleshooting

Hardware behaviors verified on the physical LOLIN C3 Mini, PN532, LOLIN D1 Mini, RC522, and NTAG215 rig. Consult the matching section when a check, test, or soak run fails.

## ESP32-C3 USB serial stalls and drops

- **Overlong lines drop their terminator.** ESP32-C3 `HWCDC` defaults to a 256-byte RX ring buffer. A burst longer than 256 bytes drops its trailing newline and leaves `LineBuffer` stuck discarding the next valid command. Keep `Serial.setRxBufferSize(1024)` before `Serial.begin()` and keep the poll byte budget at 2048 bytes in `CombiSerial.h`.
- **Completed output lines stall until the next write.** In arduino-esp32 `HWCDC`, a lost `SERIAL_IN_EMPTY` edge can leave bytes stranded in `tx_ring_buf` because `HWCDC::flush()`'s retry loop re-enables the interrupt without pulsing `usb_serial_jtag_ll_txfifo_flush()`. Do not call `txfifo_flush()` unconditionally on an empty FIFO (that races with the ISR). Instead, in `CombiSerialClass::flushTx()`, call `Serial.flush()` and only if `Serial.availableForWrite() < serialTxCapacity_` enable `USB_SERIAL_JTAG_INTR_SERIAL_IN_EMPTY`, pulse `usb_serial_jtag_ll_txfifo_flush()`, and flush again. Checking `if (Serial)` keeps it non-blocking when USB is unplugged.
- **Board stuck in download mode.** A DTR and RTS serial toggle can reset the C3 Mini into `boot:0x5 (DOWNLOAD)`. Recover it with `esptool --chip esp32c3 --port <COM> --before no-reset --after hard-reset run`.
- **Port access denied.** A running serial monitor or live dashboard holds the COM port open. Pause or stop it and wait 2 seconds for pending polls to release the port before running `npm run rig` commands.

## PN532 I2C initialization and polling

- **Direct I2C transport (`Pn532Reader.h`).** The spot box talks directly to the PN532 over `Wire.h` at 400 kHz with single-read ACK/response frames and calibrated quiet-wait windows before polling RDY (avoids stalling the PN532's 80C51 CPU with I2C interrupts).
- **Idle poll duration.** Keep `kPassiveActivationRetries` low at `0x05` so an idle `InListPassiveTarget` returns a clean zero-tag frame in about 50 ms instead of blocking BLE or serial handling.
- **`reader=missing` after moving wires.** Check SDA on GPIO8, SCL on GPIO10, 3.3 V, GND, and the PN532 I2C mode switches. Power-cycle or restart the C3 Mini so I2C bus recovery runs.

## RC522 and D1 Mini behavior

- **`reader=00` or `reader=ff`.** SPI communication with the RC522 failed. Check D2 to SDA, D5 to SCK, D7 to MOSI, D6 to MISO, D1 to RST, 3V3 to 3.3 V, G to GND, and confirm the RC522 power LED is on and header pins are soldered.
- **`reader=92` with 0 percent reads after fixing a wire.** Reconnecting a wire while the D1 Mini stays powered allows `VersionReg` reads to return `92` even though `PCD_Init()`, `RxGain_max`, and `CWGsPReg` never ran. Reset the D1 Mini via RTS or power-cycle it before re-testing.
- **RC522 reads work, but writes fail with NAK `0x05`.** The RC522 helper owns all seeding, writing, and read verification so the PN532 spot box stays close to production firmware. Cheap blue RC522 modules sometimes have weak or mistuned antenna inductors: on their own they drop to 0 percent reads outside 0 to 1 mm, while the passive PN532 coil behind the tag pulls their resonance enough to read 96 to 100 percent, yet EEPROM writes (which draw more RF power than reads) fail with NTAG215 NAK `0x05` (EEPROM write error). Fix the RC522 side (reseat closer to the tag, move the PN532 back slightly, or swap the RC522 module) rather than adding write workarounds to the spot box firmware.
- **Shared 3.3 V wiring.** Share GND between both boards. Power both readers from one board's 3V3 output or a dedicated 3.3 V regulator, rather than tying the 3V3 outputs of two onboard regulators directly together.

## Diagnosing tag write failures

Verify the tag before blaming firmware code.

1. Read pages 0 through 3 and pages 128 through 133 on the NTAG215. An unlocked NTAG215 has static lock bytes `00 00` on page 2 bytes 2 and 3, capability container `e1 10 3e 00` on page 3, dynamic lock bytes `00 00 00` on page 130, and `AUTH0` equal to `ff` on page 131 byte 3.
2. Send `GET_VERSION` (`0x60`). A genuine NXP NTAG215 returns `00 04 04 02 01 00 11 03`.
3. Send `COMPATIBILITY_WRITE` (`0xA0`) to an empty user page such as page 25. A step-1 `0x0A` ACK followed by a step-2 `0x05` NAK proves the tag is unlocked and the protocol is valid, and isolates the failure to insufficient RF power during EEPROM programming.
4. Test the tag with a phone write and with the spot box PN532 alone to separate a damaged tag from a weak reader.

## Jig spacing

The back-stop sleds in `tools/rig/jig/jig.py` leave the front face open. At slot 0, the back of a reader PCB sits 0.75 mm from tag center and 0.35 mm from a 0.8 mm card, and the card still slides out freely. When tuning spacing, place the PN532 around 10 to 15 mm back if a close PN532 coil detunes the RC522, and move the RC522 closer first.
