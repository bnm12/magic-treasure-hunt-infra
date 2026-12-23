"""Parametric jig for the NFC test rig. Run with FreeCAD's Python, see README.md.

Axes: x across, y along the line between the readers, z up. All sizes in mm.
"""

import os
import sys

sys.path.append(os.path.dirname(sys.executable))  # FreeCAD sits next to its Python
import FreeCAD  # noqa: E402
import MeshPart  # noqa: E402
import Part  # noqa: E402

V = FreeCAD.Vector

# --- Measured on the real boards to the nearest mm. Antenna centres are estimates. ---
BOARDS = {
    # width, height, distance from the bottom edge to the antenna centre
    "pn532": {"w": 43.0, "h": 40.0, "antenna": 20.0},
    "rc522": {"w": 39.0, "h": 60.0, "antenna": 20.0},  # header at the top
}
PCB_T = 2.0

# --- Tag ---
CARD_W, CARD_H = 85.6, 54.0  # standard card, lying on its long side
CARD_SLOT = 1.2
CARD_GAP = 0.4  # free play on each side
BLANK_T = 0.8

# --- Fit and adjustment ---
BOARD_GAP = 0.3  # free play on each side
PCB_GAP = 0.15  # 0.3 was slightly loose in the fit test
TOOTH_GAP = 0.2
PITCH = 2.5  # one step
D_MIN, D_MAX = 0.75, 25.75  # tag centre to the back of the reader board

# --- Structure ---
FLOOR = 3.0
RAIL_H = 5.0
BACK_PLATE = 2.0  # rear corner stops behind the board (front is open to get right up to the tag)
REACH = 1.25  # how far the upper cradle overhangs past the foot above the tag bar
POST = 8.0
OVERLAP = 2.5  # narrow rear corner overlap so pins, switches, and components stay clear
PAD = 6.0  # height of the rear corner pads
WING_X = 44.0
WING_Y0 = 8.0
TEETH = 9
TOOTH = PITCH / 2
BASE_X = 52.0
BASE_Y = 60.0
CARD_Z = FLOOR + 5.0
AXIS_Z = CARD_Z + CARD_H / 2
TAG_HALF = CARD_SLOT / 2 + 1.2
FOOT_X = 38.0
FOOT_Y = WING_Y0 + TEETH * PITCH
BOARD_Y0 = -REACH  # local y of the back of the PCB (0.75 mm from tag centre at slot 0)
BOARD_Y = BOARD_Y0  # no front plate: PCB back sits flush with the cradle front

FONT = os.environ.get("JIG_FONT", r"C:\Windows\Fonts\arialbd.ttf")


def box(x0, x1, y0, y1, z0, z1):
    return Part.makeBox(x1 - x0, y1 - y0, z1 - z0, V(x0, y0, z0))


def prism(points, direction):
    points = [V(*p) for p in points]
    return Part.Face(Part.makePolygon(points + points[:1])).extrude(V(*direction))


def mirror_x(shape):
    return shape.mirror(V(0, 0, 0), V(1, 0, 0))


def both(shape):
    return [shape, mirror_x(shape)]


def fuse(shapes):
    return shapes[0].fuse(shapes[1:]).removeSplitter()


def label(text, size, x, y, z, depth):
    folder, name = os.path.split(FONT)
    faces = []
    for char in Part.makeWireString(text, folder + "/", name, size, 0):
        if char:
            face = Part.makeFace(char, "Part::FaceMakerBullseye")
            faces.append(face.extrude(V(0, 0, depth)))
    shape = Part.makeCompound(faces)
    c = shape.BoundBox.Center
    shape.translate(V(x - c.x, y - c.y, z))
    return shape


def base():
    parts = [box(-BASE_X, BASE_X, -BASE_Y, BASE_Y, 0, FLOOR)]
    cuts = []
    for side in (1, -1):
        y0, y1 = WING_Y0, BASE_Y
        rail = box(WING_X + TOOTH_GAP, BASE_X, min(side * y0, side * y1), max(side * y0, side * y1), FLOOR, FLOOR + RAIL_H)
        parts += both(rail)
        n = 0
        while True:  # notches at (n + 0.5) * PITCH
            y = side * (n + 0.5) * PITCH
            n += 1
            if abs(y) + TOOTH > y1:
                break
            if abs(y) - TOOTH < y0:
                continue
            x = WING_X + TOOTH_GAP
            notch = prism([(x - 0.01, y - TOOTH, FLOOR), (x + TOOTH, y, FLOOR), (x - 0.01, y + TOOTH, FLOOR)], (0, 0, RAIL_H + 1))
            cuts += both(notch)
        # The front edge of a holder's wing points at the distance.
        top = FLOOR + RAIL_H - 0.6
        for d in range(5, int(D_MAX) + 1, 5):
            y = side * (d - BOARD_Y + WING_Y0)
            cuts += both(box(BASE_X - 6, BASE_X + 1, y - 0.3, y + 0.3, top, top + 1))
            if d % 10 == 0:
                for x in (BASE_X - 3, -(BASE_X - 3)):
                    cuts.append(label(str(d), 3.6, x, y + side * 2.7, top, 1))
        cuts.append(box(-25, 25, min(side * 14, side * 52), max(side * 14, side * 52), -1, FLOOR + 1))
    # Tag frame, open in the middle.
    parts.append(box(-42, 42, -TAG_HALF, TAG_HALF, FLOOR, CARD_Z))
    parts += both(box(CARD_W / 2 - 2.3, CARD_W / 2 + 5, -4, 4, FLOOR, CARD_Z + CARD_H - 4))
    edge = CARD_W / 2 + CARD_GAP
    slot = box(-edge, edge, -CARD_SLOT / 2, CARD_SLOT / 2, CARD_Z, 100)
    return fuse(parts).cut(cuts + [slot]).removeSplitter()


def holder(name):
    board = BOARDS[name]
    half = board["w"] / 2 + BOARD_GAP
    shelf = AXIS_Z - FLOOR - board["antenna"]
    top = shelf + board["h"]
    inner = half - OVERLAP
    outer = half + POST
    back_y0 = BOARD_Y + PCB_T + PCB_GAP
    back_y1 = back_y0 + BACK_PLATE
    ramp_z = RAIL_H + REACH  # 45-degree step forward above the base's card bar
    parts = [
        box(-FOOT_X, FOOT_X, 0, FOOT_Y, 0, RAIL_H),
        box(-WING_X, WING_X, WING_Y0, FOOT_Y, 0, RAIL_H),
        # Lower support block clears the tag bar; ramps forward at 45 deg above RAIL_H.
        Part.Face(
            Part.makePolygon(
                [
                    V(-outer, 0, 0),
                    V(-outer, back_y1, 0),
                    V(-outer, back_y1, shelf),
                    V(-outer, BOARD_Y0, shelf),
                    V(-outer, BOARD_Y0, ramp_z),
                    V(-outer, 0, RAIL_H),
                    V(-outer, 0, 0),
                ]
            )
        ).extrude(V(2 * outer, 0, 0)),
    ]
    for n in range(TEETH):
        y = WING_Y0 + (n + 0.5) * PITCH
        tip = prism([(WING_X - 0.01, y - TOOTH, 0), (WING_X + TOOTH, y, 0), (WING_X - 0.01, y + TOOTH, 0)], (0, 0, RAIL_H))
        parts += both(tip)
    # Side posts ramp forward at 45 deg above RAIL_H so they print without supports.
    post = Part.Face(
        Part.makePolygon(
            [
                V(half, 0, 0),
                V(half, back_y1, 0),
                V(half, back_y1, top),
                V(half, BOARD_Y0, top),
                V(half, BOARD_Y0, ramp_z),
                V(half, 0, RAIL_H),
                V(half, 0, 0),
            ]
        )
    ).extrude(V(POST, 0, 0))
    parts += both(post)
    # Back stops behind the board corners (front stays open so the PCB sits 0.75 mm from tag centre).
    parts += both(box(inner, half, back_y0, back_y1, shelf, shelf + PAD))
    z = top - PAD
    parts += both(prism([(half, back_y0, z - OVERLAP), (inner, back_y0, z), (inner, back_y0, top), (half, back_y0, top)], (0, BACK_PLATE, 0)))
    cuts = []
    for z in (shelf + 9, top - 5):  # tape or rubber band notches
        cuts += both(box(outer - 2, outer + 1, BOARD_Y0 - 1, back_y1 + 1, z, z + 4))
    cuts += both(box(5, 7.5, 18, 26, -1, RAIL_H + 1))  # cable tie for the wires
    cuts.append(label(name.upper(), 6, 0, 13, RAIL_H - 0.6, 1))
    return fuse(parts).cut(cuts).removeSplitter()


def blank():
    shape = box(-CARD_W / 2, CARD_W / 2, -CARD_H / 2, CARD_H / 2, 0, BLANK_T)
    cuts = []
    for d in (25, 30, 38):
        ring = Part.makeCylinder(d / 2 + 0.25, 1, V(0, 0, BLANK_T - 0.3))
        cuts.append(ring.cut(Part.makeCylinder(d / 2 - 0.25, 1, V(0, 0, BLANK_T - 0.3))))
    return shape.cut(cuts)


def fit_test(name):
    shelf = AXIS_Z - FLOOR - BOARDS[name]["antenna"]
    piece = holder(name).common(box(-60, 60, BOARD_Y0 - 1, 30, shelf - 1.6, shelf + 8))
    piece.translate(V(0, 0, 1.6 - shelf))
    return piece


def place(shape, d, side):
    shape = shape.copy()
    shape.translate(V(0, d - BOARD_Y, FLOOR))
    if side < 0:
        shape.rotate(V(0, 0, 0), V(0, 0, 1), 180)
    return shape


def main():
    out = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else "out")
    os.makedirs(out, exist_ok=True)
    parts = {"base": base(), "sticker-card": blank()}
    for name in BOARDS:
        parts["holder-" + name] = holder(name)
        parts["fit-test-" + name] = fit_test(name)
    for name, shape in parts.items():
        assert shape.isValid() and len(shape.Solids) == 1, name + " is not one valid solid"
        MeshPart.meshFromShape(Shape=shape, LinearDeflection=0.05, AngularDeflection=0.3).write(os.path.join(out, name + ".stl"))
        b = shape.BoundBox
        print(f"{name}: {b.XLength:.1f} x {b.YLength:.1f} x {b.ZLength:.1f} mm, {shape.Volume / 1000:.1f} cm3")

    # Every step must fit without the parts cutting into each other.
    d = D_MIN
    while d <= D_MAX:
        for name, side in (("pn532", 1), ("rc522", -1)):
            clash = place(parts["holder-" + name], d, side).common(parts["base"]).Volume
            assert clash < 0.01, f"{name} at {d} mm cuts into the base by {clash:.2f} mm3"
        d += PITCH
    print("All distances fit.")


main()
