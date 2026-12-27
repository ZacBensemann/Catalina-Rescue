"""Settled wreck detailing. Run with the Blender skill launcher and a fresh output GLB."""
import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Vector

out = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
if out.exists() or out.suffix.lower() != ".glb":
    raise ValueError("Supply a new .glb filename")
out.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
rng = random.Random(3704)
material = bpy.data.materials.new("Scorched duralumin")
material.use_nodes = True
shader = material.node_tree.nodes.get("Principled BSDF")
shader.inputs["Base Color"].default_value = (1, 1, 1, 1)
shader.inputs["Roughness"].default_value = .63
shader.inputs["Metallic"].default_value = .43
material.use_backface_culling = False  # thin, peeled sheets expose both faces

soot = "24252a"
char = "493b36"
heat = "a65a32"
wire = "bf7844"
iron = "747578"
alloy = "c5c6bc"
edge = "eee9d4"
navy = "536978"
primer = "a99449"
vertices, faces, colours = [], [], []


def blender(p):
    # Work directly from game coordinates in FormationPlane and CatalinaWreck.
    x, y, z = p
    return x, -z, y


def face(points, paint):
    start = len(vertices)
    vertices.extend(blender(p) for p in points)
    faces.append(tuple(range(start, len(vertices))))
    gain = rng.uniform(.82, 1.08)
    for colour in ([paint] * len(points) if isinstance(paint, str) else paint):
        colours.append((*[min(1, v * gain / 255) for v in bytes.fromhex(colour)], 1))


def finish(name, position):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    assert not mesh.validate()
    attr = mesh.color_attributes.new(name="Paint", type="BYTE_COLOR", domain="POINT")
    for data, colour in zip(attr.data, colours):
        data.color_srgb = colour
    obj = bpy.data.objects.new(name, mesh)
    obj.location = blender(position)
    obj.data.materials.append(material)
    bpy.context.collection.objects.link(obj)
    vertices.clear()
    faces.clear()
    colours.clear()


def pipe(path, radius, paint, sides=5):
    """Bent conduit, with continuous rings even at angular bends."""
    pts = list(map(Vector, path))
    normal = (pts[1] - pts[0]).orthogonal().normalized()
    ring = None
    for i, point in enumerate(pts):
        tangent = (pts[min(len(pts)-1, i+1)] - pts[max(0, i-1)]).normalized()
        across = tangent.cross(normal).normalized()
        normal = across.cross(tangent)
        old = ring
        ring = [point + radius * (math.cos(a)*normal + math.sin(a)*across)
                for a in (k*math.tau/sides for k in range(sides))]
        if old:
            for j in range(sides):
                face([old[j-1], old[j], ring[j], ring[j-1]], paint)
    face(ring, soot)


def spar(start, end, depth):
    # Torn I-beam with a blackened web and unpainted flange edges.
    a, b = Vector(start), Vector(end)
    h, lip = Vector((0, depth, 0)), Vector((0, 0, .065))
    face([a-h, b-h, b+h, a+h], [soot, iron, alloy, char])
    for offset in (-h, h):
        face([a+offset-lip, a+offset+lip, b+offset+lip, b+offset-lip],
             [char, iron, edge, alloy])


def peel(ribs):
    # A folded skin patch. Each station in the chord has a different rip depth.
    for prev, curr in zip(ribs, ribs[1:]):
        for k, palette in enumerate(((navy, char), (char, iron), (iron, alloy), (alloy, edge))):
            a, b = palette
            if k == 1 and rng.random() < .32:
                a = primer
            face([prev[k], curr[k], curr[k+1], prev[k+1]], [a, a, b, b])


# The torn end of the central wing sits at X 6.75 after the pylon buckles.
for z, reach, lift, skew in [(-1.55, 1.46, .32, .14), (-.78, 2.07, -.34, -.11),
                             (.14, 1.39, -.63, .17), (1.22, 1.62, .12, -.08)]:
    joint = (.63, -.04, z)
    tip = (reach, lift, z+skew)
    spar((-.32, 0, z), joint, .135)
    spar(joint, tip, .135)
    pipe([joint, (1.1, lift*.52, z+.32), tip], .032, heat, 4)
for x in (.46, .82):
    pipe([(x, -.11, -1.62), (x, .07, -.79), (x, .09, .17),
          (x, -.12, 1.3), (x+.18, .1, 1.8)], .052, iron)
for direction, start, end, curl in [(1, -2.04, -.47, .87), (1, .07, 1.79, .55),
                                    (-1, -1.65, 1.94, .42)]:
    ribs = []
    for k in range(14):
        u = k/13
        z = start + (end-start)*u
        y = direction * .29 * math.sqrt(1-(z/2.18)**2)
        lift = direction * (curl*math.sin(math.pi*u) + rng.uniform(-.09, .12))
        rip = rng.uniform(.44, 1.12)
        ribs.append([(-.81, y*.64, z), (-.16, y+direction*.073, z),
                     (.21, y+lift*.18, z), (rip-.07, y+lift*.88, z),
                     (rip, y+lift, z)])
    peel(ribs)
for i, paint in enumerate([soot, wire, soot, iron]):
    pipe([(-.3, .04, -.54+i*.23), (.36, -.22, -.43+i*.16),
          (.6, -.82-i*.14, -.46+i*.32), (1.14, -1.07-i*.14, -.54+i*.23),
          (1.59, -.93-i*.14, -.72+i*.22), (1.74, -.32-i*.21, -.86+i*.16)],
         .047 if i % 2 == 0 else .026, paint)
finish("WingRupture", (6.75, 1.76, -1.1))


def polar(angle, radius, z):
    return Vector((radius*math.cos(angle), radius*math.sin(angle), z))


# Exposed radial engine, broken cowl lip and curled strips still attached at the rear.
for i in range(14):
    a = i*math.tau/14
    pipe([polar(a, .2, -.17), polar(a, .74, -.18)], .102, iron, 6)
    pipe([polar(a, .58, -.19), polar(a, .78, -.19)], .143, char, 6)
    pipe([polar(a, .29, -.29), polar(a+.065, .78, -.31)], .026, alloy, 4)
for start, stop, flare in [(-.8, .34, .18), (.36, 1.38, .59), (1.42, 2.27, .24),
                           (2.94, 4.56, .09), (4.73, 5.46, .21)]:
    ribs = []
    for k in range(10):
        a = start+(stop-start)*k/9
        depth = rng.uniform(.26, .61)
        r = 1 + flare*math.sin(math.pi*k/9) + rng.uniform(-.05, .07)
        ribs.append([polar(a, .9, .91), polar(a, 1.03, .53), polar(a, 1.02, .08),
                     polar(a, r, -.89*depth), polar(a, r+.025, -depth)])
    peel(ribs)
pipe([polar(i*.21, .86, -.26) for i in range(-2, 16)], .047, heat)
pipe([(-.72, .54, .13), (-1.18, .7, -.17), (-1.34, .41, -.43),
      (-1.18, -.08, -.67), (-.89, -.28, -.56), (-.76, -.33, -.18)], .039, wire)
finish("BrokenRadial", (3.9, 1.98, -4.18))

# Torn fin base and severed rudder control lines on the tail-loss variant.
for side in (-1, 1):
    ribs = []
    for k in range(14):
        u = k/13
        z = -1.61+2.12*u
        height = .37 + .82*math.sin(math.pi*u) + rng.uniform(-.27, .3)
        ribs.append([(side*.07, -.17, z), (side*.19, .13, z), (side*.21, height*.56, z),
                     (side*(.28+u*.27), height-.06, z), (side*(.32+u*.27), height, z)])
    peel(ribs)
    pipe([(side*.12, -.12, -.89), (side*.11, .78, -.74),
          (side*.18, 1.47, -.48), (side*.51, 1.82, -.31)], .071, alloy)
    pipe([(side*.14, .05, -.65), (side*.29, .34, .56),
          (side*.56, -.14, 1.1), (side*.43, -.75, 1.25)], .038, wire)
pipe([(0, -.17, .18), (0, .61, .15), (.08, 1.22, -.9)], .055, iron)
finish("TailRupture", (0, 1.36, 8.7))

count = sum(len(m.loop_triangles) for m in bpy.data.meshes)
assert 0 < count < 3000, count
result = bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB",
                                    export_yup=True, export_vertex_color="ACTIVE")
assert "FINISHED" in result and out.read_bytes()[:4] == b"glTF"
print(out, out.stat().st_size, count, "triangles")
