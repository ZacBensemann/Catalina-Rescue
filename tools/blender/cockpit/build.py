"""F4U interior fittings. Run via run_blender.py with a fresh output GLB path.

Attach CockpitKit at identity below LandPlane.cockpitGroup, retaining its
animated controls, FlightPanel, original coaming, sight and CockpitDetails.
All dimensions below are in aircraft-local metres, +Z toward the pilot.
"""
import sys
from math import cos, sin, tau
from pathlib import Path
from random import Random

import bpy
from mathutils import Vector


out = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
if out.suffix.lower() != ".glb" or out.exists():
    raise ValueError("Provide a fresh .glb path")
out.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
rng = Random(1944)
vertices, faces, paints, slots = [], [], [], []
right, up, back = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
steel, nickel, brass = 0x89979A, 0xCAD0C6, 0xDBA965
oxide, edge, enamel = 0x263438, 0x799290, 0x426261
black, cream = 0x111517, 0xF5E5BB


def face(points, color, soft=False):
    offset = len(vertices)
    # Right handed game (X, Y, Z) -> Blender (X, -Z, Y). glTF undoes this.
    vertices.extend((x, -z, y) for x, y, z in points)
    faces.append(tuple(range(offset, len(vertices))))
    paints.append(color)
    slots.append(int(soft))


def worn(color, chance):
    return rng.choice((steel, nickel, edge)) if rng.random() < chance else color


def stripe(center, width, height, color, soft=False):
    a, b = width / 2, height / 2
    face([center-a-b, center+a-b, center+a+b, center-a+b], color, soft)


def turn(center, profile, steps, x=right, y=up, cap=None, wear=0):
    """Lathe sections, from the rear outer edge toward the central opening."""
    axis = x.cross(y)
    spokes = [cos(i*tau/steps)*x + sin(i*tau/steps)*y for i in range(steps)]
    prev = None
    for radius, depth, color in profile:
        row = [center + axis*depth + spoke*radius for spoke in spokes]
        if prev:
            for i in range(steps):
                face([prev[i-1], prev[i], row[i], row[i-1]], worn(color, wear))
        prev = row
    if cap is not None:
        face(prev, cap)


def screw(center, x=right, y=up):
    turn(center, [(.0063, 0, None), (.0046, .0019, nickel)], 8, x, y, steel)
    angle = rng.random()*tau
    along = x*cos(angle) + y*sin(angle)
    normal = x.cross(y)
    stripe(center + .0021*normal, along*.0084, normal.cross(along)*.0017, black)


# The five live 3:1 panel dials are on Z=.460. Their inner torus has an
# aperture radius .0776. Leave the needles, numerals and tick ring visible.
Y = .72 + .04*(.88/3)
for dial in range(-2, 3):
    center = Vector((dial*.176, Y, .460))
    turn(center, [
        (.0874, .001, None), (.0855, .0074, oxide), (.083, .0102, edge),
        (.0804, .0102, 0x3D4949), (.079, .0091, brass if dial == 0 else nickel)
    ], 36, wear=.034)
    for sx in (-1, 1):
        for sy in (-1, 1):
            screw(center + Vector((sx*.235*.88/3, sy*.226*.88/3, .0046)))


# Stitched oxblood leather over the existing padded rail. The recessed
# welt sits just above the near equator. Keep the aircraft plaque clear.
roll = Vector((0, .72 + .88/6 + .017, .512))
def wrap(start, end, radius, colors, soft):
    first, last = -1.55, 1.84
    def point(x, i):
        a = first + (last-first)*i/len(colors)
        return roll + Vector((x, radius*sin(a), radius*cos(a)))
    for i, color in enumerate(colors):
        face([point(start,i), point(end,i), point(end,i+1), point(start,i+1)], color, soft)


leather = [0x231712, 0x34211B, 0x462C21, 0x573729, 0x633D2B, 0x754D36,
           0x8C6242, 0x412919, 0x9C7050, 0x795037, 0x563D2E, 0x392219]
for start, end in [(-.388,-.203), (-.203,.203), (.203,.388)]:
    wrap(start, end, .017, leather, True)
for i in range(-38, 39):
    if abs(i) in (20, 21):
        continue
    stripe(roll + Vector((i*.010, .0075, .0156)), .006*right,
           .0013*up-.0006*back, rng.choice((brass, 0xC99568, 0xBA945F)), True)
for s in (-1, 1):
    for x in (s*.20256, s*.38824):
        wrap(x-.007, x+.007, .0183, [oxide, enamel, edge, enamel, enamel, edge, oxide], False)
        for dx in (-.006, .006):
            wrap(x+dx-.001, x+dx+.001, .0187, [steel]*7, False)


# Raised channel on the pilot side of each armoured windscreen upright.
# The flange follows the existing 18 mm radius strut. No new glazing.
for s in (-1, 1):
    base = Vector((s*.329, .72+.88/6+.028, .482))
    head = Vector((s*.307, 1.11, .684))
    y = (head-base).normalized()
    x = y.cross(back).normalized()
    z = x.cross(y)
    profile = [(-.014, .01), (-.013, .018), (-.011, .020),
               (.011, .020), (.013, .018), (.014, .01)]
    def point(i, t):
        dx, dz = profile[i]
        return base.lerp(head, t) + dx*x + dz*z
    for index, color in enumerate((oxide, edge, enamel, edge, oxide)):
        for j in range(12):
            a = .06 + .076*j
            b = a+.076
            face([point(index,a), point(index+1,a), point(index+1,b), point(index,b)],
                 worn(color, .16 if index in (1,3) else 0))
    for t in (.12,.31,.50,.69,.88):
        screw(base.lerp(head,t) + .0201*z, x, y)
    for t in (.16,.547,.77):
        stripe(base.lerp(head,t)+.02025*z-.008*x, .0016*x, .012*y, steel)


# Nickel collars around the rocker stalks. The five handles on each side
# keep their existing tilt and finish. Leave the gear jewel at X=.1232 free.
strip = .72 - .88/3*.39
for s in (-1,1):
    for i in range(-2,3):
        p = Vector((s*.88*.292 + i*.88*.039, strip, .470))
        turn(p, [(.013, 0, None), (.012, .004, oxide), (.0101, .005, steel)], 10)
        stripe(p + .018*up+.0006*back, .011*right, .002*up, cream)
    # Knurled adjusters either side of the stick, indexed with enamel bars.
    p = Vector((s*.074, strip, .460))
    turn(p, [(.024, 0, None), (.024, .006, oxide), (.021, .008, brass),
             (.017, .008, black), (.017, .032, oxide), (.014, .035, steel)],
         20, cap=black)
    for i in range(10):
        a = i*tau/10
        u = cos(a)*right + sin(a)*up
        stripe(p + u*.0172 + back*.020, .002*back.cross(u), .018*back, edge)
    u = .5*s*right + .866*up
    stripe(p + u*.007 + back*.0355, .003*u.cross(back), .012*u, cream)
    for i in range(-3,4):
        a = i*.40
        u = sin(a)*right + cos(a)*up
        stripe(p + u*.029 + back*.001, .002*u.cross(back), .004*u, cream)
    # Dress the two MK 8 adjustment caps below the reflector lens.
    p = Vector((s*.097, .72+.88/6+.049, .507))
    turn(p, [(.013, -.002, None), (.0125, .002, brass), (.0105, .003, nickel)],
         16, cap=oxide)
    stripe(p + .0035*back, .013*right, .002*up, black)


mesh = bpy.data.meshes.new("CockpitKit")
mesh.from_pydata(vertices, [], faces)
mesh.update()
assert not mesh.validate()
assert sum(len(face.vertices)-2 for face in mesh.polygons) <= 5000
obj = bpy.data.objects.new("CockpitKit", mesh)
bpy.context.collection.objects.link(obj)
colors = mesh.color_attributes.new(name="Patina", type="BYTE_COLOR", domain="POINT")
for poly, paint, slot in zip(mesh.polygons, paints, slots):
    poly.material_index = slot
    rgba = tuple(((paint >> n) & 255)/255 for n in (16,8,0)) + (1,)
    for vertex in poly.vertices:
        colors.data[vertex].color_srgb = rgba
for name, metalness, roughness in [("Anodized trim", .46, .38), ("Saddle leather", 0, .81)]:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Metallic"].default_value = metalness
    shader.inputs["Roughness"].default_value = roughness
    tint = mat.node_tree.nodes.new("ShaderNodeVertexColor")
    tint.layer_name = colors.name
    mat.node_tree.links.new(tint.outputs["Color"], shader.inputs["Base Color"])
    mesh.materials.append(mat)
obj.select_set(True)
bpy.context.view_layer.objects.active = obj
result = bpy.ops.export_scene.gltf(filepath=str(out), use_selection=True, export_format="GLB",
                                   export_yup=True, export_animations=False)
assert "FINISHED" in result and out.read_bytes()[:4] == b"glTF"
print(out, out.stat().st_size, "bytes")
