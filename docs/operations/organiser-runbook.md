# Event organiser runbook

This guide is for volunteers setting up and running a treasure hunt. No coding knowledge is required.

For project background and terms, see [project-overview-and-current-state.md](../reference/project-overview-and-current-state.md) and [CONTEXT.md](../../CONTEXT.md). Recent firmware and website changes have only been tested in software; no real phone or physical spot box test has been run yet.

![Diagram of the setup](../images/complete_setup_diagram.png)

## Contents

1. [Before the event](#before-the-event)
2. [Configuring spot boxes](#configuring-spot-boxes)
3. [Initialising wands](#initialising-wands)
4. [Helping children scan wands](#helping-children-scan-wands)
5. [Field troubleshooting](#field-troubleshooting)

## Before the event

### Prepare hunt content

Each hunt year lives in `website/public/hunts/<YYYY>/` with a `hunt.json` file and an `images/` folder. See [`website/public/hunts/README.md`](../../website/public/hunts/README.md) for the exact format.

When hunt files are pushed to the `main` branch, GitHub Actions builds and publishes the updated website automatically within a few minutes.

### Power each spot box

Each spot box needs 5 V power through its USB-C port.

- **Wall charger.** Use any standard 5 V USB-C phone charger where a power socket is available.
- **Powerbank.** Use a powerbank where no wall socket is nearby. A 10,000 mAh powerbank runs a box for roughly 24 to 48 hours.

**Powerbank auto-off warning.** Some powerbanks turn off after 30 to 60 minutes when a device draws low current. If a spot box stops working while the powerbank still has charge, switch to a powerbank with an always-on or low-current mode.

Flip the power switch to ON. The spot box takes about 3 seconds to start up. Spot boxes always work offline. They currently have no light or sound feedback when tapped; light and sound feedback is planned, not built.

### Plan a rehearsal

Before the October 2027 event, run a full rehearsal with all 10 spot boxes, real wands, and the shared Android scanning station. Test lifting a wand early during a tap, tapping the same spot twice, tapping a nearly full wand, and using a phone in flight mode once offline website support is finished.

## Configuring spot boxes

**Unconfigured boxes write spot 3 for year 2026.** Every new or erased spot box defaults to spot 3, year 2026, and will write that onto wands. Configure and verify every box before putting it out.

Open the management app by adding `/management/` to the website address. No password is needed. Tap **Spot Configurator** in the bottom navigation.

### Connect over USB on a laptop

Use a laptop with Chrome or Edge. Web Serial does not work in Safari, Firefox, or Chrome on Android phones.

1. Connect the spot box to the laptop with a USB-C data cable.
2. Open **Spot Configurator** and click **Connect USB**.
3. Pick the serial port in the browser dialog, often labelled "USB JTAG" or "CP210x".
4. Wait about 3 seconds. The **Received Data** box shows the startup lines and current settings:

```text
PN532 spot writer (C3 Mini, I2C + BLE)
Configured spotId=3 huntYear=2026
Ready. Present NTAG216 tag.
```

### Connect over Bluetooth on an Android phone or laptop

Use Bluetooth when a box is already mounted or when configuring from Chrome on an Android phone.

1. Press and hold the button through the Bluetooth pinhole with a toothpick or paperclip. Keep holding it.
2. In **Spot Configurator**, tap **Connect Bluetooth**.
3. Choose **NFC Config** in the device list.
4. Release the button once **Connected** appears.

Hold the button before tapping **Connect Bluetooth**, or the box will not advertise over Bluetooth.

### Set the hunt year and spot ID

Once connected, pick the **Hunt Year** and **Spot ID** from the dropdowns. The hunt title and spot name appear below the dropdowns. Each change is sent immediately and saved permanently inside the spot box, surviving power cuts.

In **Received Data**, confirm lines like these appear:

```text
OK: spotId = 3
CONFIG:3,2026
OK: Config saved to EEPROM.
```

### Test each spot box

Before placing a box in the field:

1. Tap an initialised test wand against the tap area and hold it still for 2 seconds.
2. Confirm **Received Data** prints:

```text
SUCCESS: spot 3 written to year 2026
```

3. Scan the same wand on the main website on an Android phone and confirm the spot appears as **Collected** under the right year.

## Initialising wands

Every blank wand must be initialised before spot boxes accept it. Initialisation writes the main website URL to Record 1, the child's name, and the creation year.

**Only initialise blank wands.** Today, **Initialize Wand** overwrites the wand without checking for existing progress and erases any collected spots. Do not run it on a wand that already has hunt progress. Keeping existing progress when re-initialising a wand is planned, not built.

### Steps

You need an Android phone with Chrome and the management app open at `/management/`.

1. Open the **Wand Workshop** tab in the bottom navigation.
2. Type the child's name in **Owner name**, up to 127 UTF-8 bytes.
3. Check **Creation year**. It defaults to the newest hunt year.
4. Tap **Initialize Wand**.
5. Hold the wand tip still against the back of the phone near the centre. On most Android phones the NFC antenna sits near or just above centre.
6. Wait for the confirmation message. The name field clears automatically and the name appears under **Recent Initializations**, which lists the last 5 wands.

For faster setup before an event, have one volunteer hand over blank wands while another enters names and taps. Each wand takes about 2 seconds to write.

## Helping children scan wands

### Supported phones

Scanning hunt progress requires Chrome on Android. iPhones can open the website link stored in Record 1, but iPhone browsers cannot read wand progress through Web NFC. Keep a shared Android scanning station available for families with iPhones.

### Scanning steps

1. Open the main website in Chrome on Android.
2. If the **Enable Wand Scanner?** popup appears, tap **Enable NFC**.
3. Wait until the screen says `Hold your wand close to begin your magical adventure!`.
4. Hold the wand tip still against the back of the phone for 2 seconds.
5. The screen shows `Your wand is responding...`, then displays the **Owner** and **Crafted** card, year tabs if the wand has multiple years, a progress bar, and spot cards marked **Collected** or **Undiscovered** with hints.

To switch between English and Danish, open the **Toybox** tab on the main website and choose **English** or **Dansk** under **Language**.

### Installing as an app

In Chrome on Android, open the three-dot menu and tap **Add to home screen** or **Install app**. The **Toybox** tab also shows an **Install App** button when the browser offers installation.

Reliable offline use after one online visit is planned, not built. Today's website does not cache every script, stylesheet, and hunt image reliably in advance, so load the website with an internet connection during the event.

### Common questions from families

**The screen stays on "Preparing NFC scanner..."**
Check that NFC is turned on in Android Settings under Connected devices, then refresh the page and tap **Enable NFC**.

**Scanning the wand shows "Wand detected!" briefly, then stays on the scan prompt.**
The wand is probably not initialised yet, so it has no owner metadata or hunt records. Bring it to the organiser station to check and initialise it if it is blank.

**The wand shows the child's name and "No hunt data found on your wand yet. Visit a magic spot!"**
The wand is initialised, but no spot has been collected yet. Tap the wand at a spot box and hold it still for 2 seconds.

**The website shows 0 spots after tapping a spot box.**
Confirm the spot box is switched on, then tap again and hold the wand tip completely still for 2 seconds. If it still fails, power-cycle the spot box.

## Field troubleshooting

### Quick reference

| Problem | First step |
| --- | --- |
| Spot box stops writing | Power-cycle the spot box and check the powerbank |
| Tap does not register | Hold the wand tip still for 2 full seconds and try again |
| Bluetooth device does not appear | Hold the pinhole button before tapping **Connect Bluetooth** |
| USB connection does not work | Use desktop Chrome or Edge and a USB-C data cable, not a charge-only cable |
| Spot box writes the wrong spot or year | Connect in **Spot Configurator** and set the right **Hunt Year** and **Spot ID** |

### Power-cycling a spot box

1. Switch the spot box OFF, or unplug its USB-C cable.
2. Wait 5 to 10 seconds.
3. Switch it ON and wait about 3 seconds for startup.
4. Test with an initialised wand.

If it still fails, connect in **Spot Configurator** and read **Received Data**.

### Reading spot box messages

Connect in **Spot Configurator** and watch **Received Data** while tapping a wand:

- `SUCCESS: spot <id> written to year <year>`
  The spot was written and verified.
- `ALREADY COLLECTED: spot <id> year <year>`
  The wand already has this spot. Nothing was written.
- `TRY AGAIN: hold the wand still until it is done.`
  The wand moved or the write could not be verified. Tap the same wand on the same spot box immediately before anyone else taps it. The box remembers the unfinished write and completes it. If one wand fails repeatedly across different boxes, pull it aside for hardware inspection.
- `NOT SET UP: initialize this wand first. Nothing was written.`
  The box found no valid wand data. If the wand is blank, initialise it in **Wand Workshop**. If it has worked before, do not initialise it, because that erases its progress. A tap may have been cut short at another spot box, so tap it again on the box where it last failed. If that does not help, set the wand aside.
- `NO ROOM: the wand is full. Shorten Record 1. Nothing was written.`
  The wand ran out of space. On the main website, open the **Toybox** tab, write a shorter link or note under **Default Tap Action**, then tap the spot box again. Collected spots are preserved.
- `Not NTAG21x/Ultralight (UID != 7 bytes), skipping write.`
  A phone, payment card, or non-wand tag was tapped. The box ignored it safely.

### Bluetooth will not connect

- Stand within about 10 metres of the spot box.
- Hold the pinhole button before tapping **Connect Bluetooth**.
- Only one phone or laptop can connect at a time. Disconnect any previous session first.
- If a prior session dropped without disconnecting cleanly, power-cycle the spot box.

### A child lost their wand

Progress is stored only on the physical wand, with no server backup. Today you can initialise a new blank wand with the child's name so they can start fresh. A **Repair wand** page in management to rebuild a lost wand with its prior spots is planned, not built.

### A spot box wrote the wrong spot ID

1. Connect to the box in **Spot Configurator** and fix its **Hunt Year** and **Spot ID** first.
2. **Today there is no tool to remove a wrong spot from a wand.**
3. To grant affected children the spot they actually visited, open the **main website**, not `/management/`, on an Android phone. Open the **Toybox** tab, scroll to **Admin Tools**, and use **Unlock Test Treasure** to add the correct spot ID for the hunt year. That tool can only add spots and cannot remove the wrong one.

Removing wrong spots and editing a wand's collected spots is part of the planned **Repair wand** page in management.
