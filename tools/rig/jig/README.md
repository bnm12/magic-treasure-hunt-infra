# Test rig jig

A printed jig that holds the two readers facing each other with the tag between them. [`jig.py`](jig.py) is the parametric source. Both boards fit the printed fit test. The full jig has not been tried yet.

| Part | Print | Purpose |
| --- | --- | --- |
| `base` | 1 | Holds the card upright and has the distance scale |
| `holder-pn532` | 1 | Spot box reader |
| `holder-rc522` | 1 | Test helper reader |
| `sticker-card` | Only for a sticker tag | Card-sized blank. Put the sticker in the middle of the rings. |
| `fit-test-*` | 1 of each, first | Small strips that check the board width and thickness. The longer strip is for the PN532. |

## Measure first

The board sizes at the top of `jig.py` were measured to the nearest millimetre: PN532 43 x 40 x 2 mm and RC522 39 x 60 x 2 mm. The antenna centres are estimates. For other boards, measure again and update `BOARDS` and `PCB_T`. The PN532 stands on its 43 mm side.

## Make the files

Run from the repository root. This needs FreeCAD and uses the Python that comes with it. Checked with FreeCAD 26.3. Change the path if yours is installed elsewhere.

```powershell
& "$env:LOCALAPPDATA\Programs\FreeCAD 26.3\bin\python.exe" tools/rig/jig/jig.py tools/rig/.local/jig
```

The script also checks that both holders fit the base at every distance.

## Print

PLA, 0.4 mm nozzle, 0.20 mm layers, no supports. Print the parts in the orientation they are saved in. Do not use filament with metal or carbon in it.

## Put it together

1. Stand each board on its holder's shelf with the flat back towards the tag and the parts, switches and pins facing out. The RC522 goes with its pin header at the top.
2. Hold each board against the rear corner stops with a strip of tape across the side posts (or a rubber band/cable tie on slots further back). Do not use metal.
3. Slide the card into the frame from above.
4. Lower the holders into the base, one on each side. The front edge of the toothed part points at the distance in mm from the tag to the back of the board.
5. Tie the wires to the two slots in the foot so they do not pull on the holder.

Start at 10.75 mm on the PN532 and 0.75–3.25 mm on the RC522, then run `npm run rig -- check`. Lift a holder to move it. Each step is 2.5 mm, from 0.75 to 25.75 mm. (If you use an older base printed with a 5–30 mm scale, each mark sits 4.25 mm closer with these sleds.)
