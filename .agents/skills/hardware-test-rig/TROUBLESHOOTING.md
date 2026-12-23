# Hardware test rig troubleshooting

Hardware behaviors verified on the physical LOLIN C3 Mini, PN532, LOLIN D1 Mini, RC522, and NTAG215 rig. Consult the matching section when a check, test, or soak run fails.

## ESP32-C3 USB serial stalls and drops

- **Overlong lines drop their terminator.** ESP32-C3 `HWCDC` defaults to a 256-byte RX ring buffer. A burst longer than 256 bytes drops its trailing newline and leaves `LineBuffer` stuck discarding the next valid command. Keep `Serial.setRxBufferSize(1024)` before `Serial.begin()` and keep the poll byte budget at 2048 bytes in `CombiSerial.h`.
- **Completed output lines stall until the next write.** ESP32-C3 `HWCDC::write()` can leave bytes sitting in `tx_ring_buf` after an ISR race until another write arrives. Keep `if (Serial) Serial.flush();` inside `CombiSerialClass::flushTx()`. Checking `if (Serial)` keeps the flush non-blocking when no USB host is attached.
- **Board stuck in download mode.** A DTR and RTS serial toggle can reset the C3 Mini into `boot:0x5 (DOWNLOAD)`. Recover it with `esptool --chip esp32c3 --port <COM> --before no-reset --after hard-reset run`.
- **Port access denied.** A running serial monitor or live dashboard holds the COM port open. Pause or stop it and wait 2 seconds for pending polls to release the port before running `npm run rig` commands.

## PN532 I2C initialization and polling

- **`pn532.begin()` resets `Wire` settings.** Elechouse `PN532_I2C::begin()` calls `Wire.begin()` with no pin or clock arguments. Always call `Wire.begin(sda, scl)` and `Wire.setClock(400000)` again after `pn532.begin()`.
- **Timeouts double inside `PN532_I2C::readResponse()`.** `getResponseLength()` returns `-1` on timeout, which `readResponse()` truncates to `uint8_t(255)` and polls for a second full timeout period. Keep `kPassiveActivationRetries` low at `0x05` so an idle poll returns a clean zero-tag frame in about 50 ms instead of timing out.
- **`reader=missing` after moving wires.** Check SDA on GPIO8, SCL on GPIO10, 3.3 V, GND, and the PN532 I2C mode switches. Power-cycle or restart the C3 Mini so I2C bus recovery runs.

## RC522 and D1 Mini behavior

- **`reader=00` or `reader=ff`.** SPI communication with the RC522 failed. Check D2 to SDA, D5 to SCK, D7 to MOSI, D6 to MISO, D1 to RST, 3V3 to 3.3 V, G to GND, and confirm the RC522 power LED is on and header pins are soldered.
- **`reader=92` with 0 percent reads after fixing a wire.** Reconnecting a wire while the D1 Mini stays powered allows `VersionReg` reads to return `92` even though `PCD_Init()`, `RxGain_max`, and `CWGsPReg` never ran. Reset the D1 Mini via RTS or power-cycle it before re-testing.
- **RC522 reads work only with the PN532 present, and writes fail with NAK `0x05`.** Cheap blue RC522 modules often have weak or mistuned antenna inductors. On their own they drop to 0 percent reads outside 0 to 1 mm, while the passive PN532 coil behind the tag pulls their resonance enough to read 96 to 100 percent. EEPROM writes draw more RF power than reads and fail with NTAG215 NAK `0x05`, meaning EEPROM write error. `tools/rig/rig.mjs` handles this automatically by falling back to `test:write` on the spot box PN532 to prepare the tag while keeping every verification read on the RC522.
- **Shared 3.3 V wiring.** Share GND between both boards. Power both readers from one board's 3V3 output or a dedicated 3.3 V regulator, rather than tying the 3V3 outputs of two onboard regulators directly together.

## Diagnosing tag write failures

Verify the tag before blaming firmware code.

1. Read pages 0 through 3 and pages 128 through 133 on the NTAG215. An unlocked NTAG215 has static lock bytes `00 00` on page 2 bytes 2 and 3, capability container `e1 10 3e 00` on page 3, dynamic lock bytes `00 00 00` on page 130, and `AUTH0` equal to `ff` on page 131 byte 3.
2. Send `GET_VERSION` (`0x60`). A genuine NXP NTAG215 returns `00 04 04 02 01 00 11 03`.
3. Send `COMPATIBILITY_WRITE` (`0xA0`) to an empty user page such as page 25. A step-1 `0x0A` ACK followed by a step-2 `0x05` NAK proves the tag is unlocked and the protocol is valid, and isolates the failure to insufficient RF power during EEPROM programming.
4. Test the tag with a phone write and with the spot box PN532 alone to separate a damaged tag from a weak reader.

## Jig spacing

The back-stop sleds in `tools/rig/jig/jig.py` leave the front face open. At slot 0, the back of a reader PCB sits 0.75 mm from tag center and 0.35 mm from a 0.8 mm card, and the card still slides out freely. When tuning spacing, place the PN532 around 10 to 15 mm back if a close PN532 coil detunes the RC522, and move the RC522 closer first.
