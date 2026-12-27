"""Blender source for the static, exterior-only F4U fittings in LandPlane.ts.

Run via run_blender.py tools/blender/corsair/build.py path/to/fresh.glb
Dimensions below are in flight coordinates, in metres. The existing aircraft
still supplies paint, cabin, propeller, moving surfaces and landing gear.
"""
from math import cos, sin, tau, sqrt
from pathlib import Path
import sys
import bpy
from mathutils import Vector

out = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
if out.suffix.lower() != ".glb" or out.exists():
    raise ValueError("Choose a fresh .glb output path")
out.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)

vertices, faces, colours = [], [], []
soot, rubber, gunmetal, slate = 0x100F12, 0x222932, 0x354451, 0x4F6571
steel, edge, brass, heat = 0x80929B, 0xC5C5B6, 0xC58B46, 0x8F6250


def vertex(p, paint):
    x, y, z = p
    vertices.append((x, -z, y))  # Blender is Z-up
    colours.append(tuple(((paint >> shift & 255) / 255) ** 2.2 for shift in (16, 8, 0)) + (1,))
    return len(vertices) - 1


def loft(rows, flip=False, loop=False):
    """Join closed profiles. Each row runs anticlockwise viewed from its far end."""
    first = last = None
    for row in rows:
        ring = [vertex(point, paint) for point, paint in row]
        if flip:
            ring.reverse()
        if last:
            for i in range(len(ring)):
                faces.append((last[i-1], last[i], ring[i], ring[i-1]))
        else:
            first = ring
        last = ring
    if loop:
        for i in range(len(first)):
            faces.append((last[i-1], last[i], first[i], first[i-1]))
    else:
        faces.extend([first[::-1], last])


def turned(start, axis, profile, count=8):
    """Distance along spindle, radius, finish. Returning lips form dark bores."""
    n = Vector(axis).normalized()
    u = n.orthogonal().normalized()
    v = n.cross(u)
    rim = [u*cos(i*tau/count) + v*sin(i*tau/count) for i in range(count)]
    loft([[(Vector(start)+n*d+r*p, colour) for p in rim] for d, r, colour in profile])


# Flared cowling shutters wrap the 18 existing flat flap bases. Each panel
# rolls over an exposed alloy lip into a recessed, shadowed trailing edge.
for i in range(18):
    a = i*tau/18
    rows = []
    for t in (-.164, 0, .164):
        rows.append([((r*cos(a+t), .16+r*sin(a+t), z), colour)
                     for r, z, colour in ((.758,-2.435,gunmetal), (.789,-2.39,slate),
                                         (.826,-2.164,gunmetal), (.819,-2.148,steel),
                                         (.773,-2.16,soot), (.752,-2.32,rubber))])
    loft(rows, flip=True)

    # Ribbed jackets over the procedural barrels, leaving the individual
    # pushrods exposed. The second bank is darker and staggered by half a fin.
    prev = None
    for j in range(12):
        r = .266 + .026*j + .013*(i%2)
        ridge = j%2
        depth = .067 + ridge*(.008 if i%2 else .014)
        width = min(.057, r*.161)
        tint = (0x293039 if i%2 else 0x4D5151) if ridge else 0x111518
        row = []
        for t in (-1,-.31,.31,1):
            side = width*t
            p = (r*cos(a)-side*sin(a), .16+r*sin(a)+side*cos(a),
                 -3.62-(depth if abs(t)<1 else .018))
            row.append(vertex(p, tint if abs(t)<1 else rubber))
        if prev:
            for k in range(3):
                faces.append((prev[k],prev[k+1],row[k+1],row[k]))
        prev = row
    if i%2==0:
        turned((.234*cos(a), .16+.234*sin(a), -3.717), (0,0,-1),
               [(0,.018,soot), (.018,.017,slate), (.021,.013,0xA78B68)], 5)

# A rolled sheet-metal intake surrounds the engine. Its return runs back
# behind the heads. Keep the flared rim behind the propeller at Z -3.88.
rows = []
for i in range(36):
    a = i*tau/36
    rows.append([((r*cos(a), .16+r*sin(a), z), colour)
                 for r,z,colour in ((.627,-3.586,gunmetal), (.643,-3.684,0x273E52),
                                    (.624,-3.744,0x334A58), (.583,-3.751,0x1F313E),
                                    (.556,-3.724,0x111C25), (.568,-3.58,soot))])
loft(rows, loop=True)

turned((0,.16,-3.605), (0,0,-1),
       [(0,.286,rubber), (.061,.281,0x151A1E), (.099,.258,0x36424A),
        (.124,.246,0x252B31), (.136,.195,0x1C262B), (.156,.132,slate),
        (.239,.132,rubber)], 18)


def wing(x, z):
    """Upper surface of gull(), before the flap hinges and tip taper."""
    span = max(0, (x-2)/4.25)
    chord = 2.61-1.38*span
    u = .47+(z+.55-.35*span)/chord
    return (-.08-.275*min(x,2)+.89*span
            + chord*(.014+.069*sqrt(1-(2*u-1)**2)*(1.38-.82*u)))


for s in (-1, 1):
    # Heat-blue and copper oxidation on short exhaust stacks. The light rim
    # surrounds an inset black core visible from the chase camera.
    for j in range(3):
        a = -.12-.19*j
        turned((s*.697*cos(a), .16+.697*sin(a), -2.285),
               (s*.31*cos(a), .31*sin(a), 1),
               [(0,.067,rubber), (.136,.063,slate), (.223,.059,heat),
                (.294,.056,steel), (.296,.042,brass), (.246,.04,soot)], 9)
        x = 2.72+j*.25
        turned((s*x, -.45+j*.052, -1.65+j*.046), (0,0,-1),
               [(-.12,.073,gunmetal), (-.02,.059,steel), (.018,.049,gunmetal),
                (.02,.034,edge), (.005,.031,soot)])

        # Small raised hinge knuckles along the stencilled ammunition doors.
        z = -.55+.35*(x-2)/4.25
        h = wing(x,z)
        turned((s*x,h+.005,z), (s,.223,0),
               [(-.082,.018,rubber), (-.055,.022,steel), (.059,.022,slate),
                (.082,.018,edge)], 6)

    # Bevelled, painted fold lock shoes contour the concave wing bend. The
    # existing hinge pins sit within them at three stations on each wing.
    for anchor in (-1.24,-.5,.17):
        rows = []
        for dz, width, rise, paint in ((-.07,.061,.012,rubber), (.012,.104,.043,slate),
                                      (.136,.104,.042,gunmetal), (.201,.074,.013,steel)):
            z = anchor+dz
            rows.append([((s*x, wing(x,z)+dy, z), c) for x, dy, c in
                         ((2-width,-.028,rubber), (2+width,-.028,rubber),
                          (2+width,.008,gunmetal), (2+width*.64,rise,paint),
                          (2,rise+.02,steel), (2-width*.64,rise,paint),
                          (2-width,.008,gunmetal))])
        loft(rows, flip=s<0)
        turned((s*2.014, wing(2.014,anchor+.082)+.035, anchor+.082), (0,1,0),
               [(0,.032,rubber), (.027,.031,brass), (.033,.023,edge)], 6)

    # Reinforced sliding hood sills bridge the cut-down cockpit skin and
    # the existing external rails. Taper to the dorsal spine at the rear.
    rows = []
    for z, x in ((.09,.303), (.32,.464), (.73,.493), (1.25,.514),
                 (1.68,.487), (2.12,.448), (2.34,.421), (2.51,.238)):
        rows.append([((s*(x+dx),y,z),c) for dx,y,c in
                     ((-.13,.431,rubber), (-.044,.44,rubber), (0,.565,slate),
                      (.004,.608,steel), (-.014,.622,gunmetal), (-.118,.591,rubber))])
    loft(rows, flip=s<0)
    for z in (.68,1.65,2.12):
        turned((s*.445,.633,z), (s,0,0),
               [(0,.046,rubber), (.059,.044,slate), (.068,.032,steel),
                (.071,.017,brass)], 6)

# Tapered aerial shoe and insulated strain relief follow the existing wire.
turned((0,.632,2.49), (0,1.08,.34),
       [(0,.123,gunmetal), (.065,.111,slate), (.104,.066,steel),
        (.275,.044,gunmetal), (1.086,.023,slate), (1.135,.04,brass)], 8)
for z in (2.93,4.98):
    turned((0,1.71+(z-2.83)*.19/2.35,z), (0,.19,2.35),
           [(0,.011,gunmetal), (.024,.022,edge), (.085,.022,steel), (.108,.009,brass)], 6)

mesh = bpy.data.meshes.new("CorsairExterior")
mesh.from_pydata(vertices, [], faces)
assert not mesh.validate()
mesh.update()
assert all(p.area > 1e-8 for p in mesh.polygons)
assert len(mesh.loop_triangles) <= 5200
attribute = mesh.color_attributes.new(name="Wear", type="BYTE_COLOR", domain="POINT")
for point, colour in zip(attribute.data, colours):
    point.color = colour

material = bpy.data.materials.new("WeatheredAlloy")
material.use_nodes = True
material.use_backface_culling = True
tree = material.node_tree
shader = next(node for node in tree.nodes if node.type == "BSDF_PRINCIPLED")
shader.inputs["Metallic"].default_value = .39
shader.inputs["Roughness"].default_value = .43
paint = tree.nodes.new("ShaderNodeVertexColor")
paint.layer_name = "Wear"
tree.links.new(paint.outputs["Color"], shader.inputs["Base Color"])
mesh.materials.append(material)
obj = bpy.data.objects.new("CorsairExterior", mesh)
bpy.context.collection.objects.link(obj)
obj.select_set(True)
bpy.context.view_layer.objects.active = obj
result = bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB",
                                   use_selection=True, export_yup=True)
if "FINISHED" not in result or out.read_bytes()[:4] != b"glTF":
    raise RuntimeError("GLB export failed")
print(out, out.stat().st_size, "bytes,", len(mesh.loop_triangles), "triangles")
