"""Build the three instanced Pacific shoreline meshes in Blender 5.3.

Run from the repository root with a fresh revision directory:
python "$HOME/.codex/skills/blender-web-games/scripts/run_blender.py" tools/blender/forest/build.py screenshots/blender/forest/v02/coast.glb
"""
from math import cos, exp, pi, sin, tau
from pathlib import Path
import sys

import bpy


class Sculpture:
    def __init__(self):
        self.positions, self.faces, self.paint = [], [], []

    def point(self, x, y, z, rgb, light=1):
        # Coordinates are given in game metres. Model in Blender's Z-up space.
        self.positions.append((x, -z, y))
        self.paint.append(tuple(min(1, light*c/255) for c in rgb) + (1,))
        return len(self.positions)-1

    def loft(self, rings, bottom, top):
        n = len(rings[0])
        for i in range(n):
            j = (i+1) % n
            self.faces.append((bottom, rings[0][i], rings[0][j]))
            for a, b in zip(rings, rings[1:]):
                self.faces.append((a[i], b[i], b[j], a[j]))
            self.faces.append((rings[-1][i], top, rings[-1][j]))

    def finish(self, name, finish, roughness):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.positions, [], self.faces)
        if mesh.validate():
            raise ValueError(f"Invalid faces in {name}")
        for poly in mesh.polygons:
            poly.use_smooth = True
        tint = mesh.color_attributes.new(name="Paint", type="FLOAT_COLOR", domain="POINT")
        for dst, src in zip(tint.data, self.paint):
            dst.color_srgb = src
        material = bpy.data.materials.new(finish)
        material.use_nodes = True
        material.use_backface_culling = name != "frond"
        nodes = material.node_tree.nodes
        paint = nodes.new("ShaderNodeVertexColor")
        paint.layer_name = tint.name
        shader = nodes.get("Principled BSDF")
        shader.inputs["Roughness"].default_value = roughness
        material.node_tree.links.new(paint.outputs["Color"], shader.inputs["Base Color"])
        mesh.materials.append(material)
        bpy.context.collection.objects.link(bpy.data.objects.new(name, mesh))


def palm():
    s = Sculpture()
    # Scalloped root flare, paired scar lips and pale, fibrous internodes.
    levels = [(0, .57, (63, 47, 33)), (.37, .48, (108, 77, 51))]
    for k in range(11):
        y = .66 + .68*k + .07*sin(3.4*k)
        r = .245 + .19*(1-k/11)**1.4
        levels.extend([(y, r+.015, (139, 106, 77)), (y+.07, r+.05, (171, 143, 107)),
                       (y+.14, r, (83, 61, 44))])
    levels.extend([(8.1, .295, (120, 95, 58)), (8.46, .34, (79, 65, 37)),
                   (8.78, .31, (134, 132, 57)), (9, .2, (128, 149, 66))])
    rows = []
    for y, r, colour in levels:
        bow = sin(pi*y/9)
        row = []
        for i in range(11):
            a = tau*i/11 + .14*y
            radius = r*(1+.048*cos(5*a-y*.4)+.092*exp(-y)*sin(4*a))
            lip = .044*sin(2*a+y*.7) if 0 < y < 9 else 0
            stripe = .97+.088*sin(4*a-.31*y)+.065*cos(5*a+y*.77)
            row.append(s.point(.35*bow+radius*cos(a), y+lip,
                               .16*sin(tau*y/9)+radius*sin(a), colour, stripe))
        rows.append(row)
    s.loft(rows, s.point(0, 0, 0, (63, 47, 33)), s.point(0, 9, 0, (102, 125, 49)))

    # Folded sockets fan outward and overlap the eight petioles.
    for i in range(8):
        a = tau*i/8
        def boot(angle, y, r, tint):
            return s.point(r*cos(a+angle), y, r*sin(a+angle), tint)
        left = boot(-.46, 8.07, .26, (85, 60, 32))
        right = boot(.46, 8.12, .26, (107, 77, 39))
        ridge = boot(0, 8.58, .56, (165, 130, 56))
        tip = boot(.09, 8.98, .74+.09*sin(3*a), (127, 148, 60))
        s.faces.extend([(left, ridge, right), (left, tip, ridge), (ridge, tip, right)])

    # Nest husks in two uneven bunches below the crown.
    for i, a in enumerate((.3, 1.1, 1.95, 3.6, 4.5, 5.35)):
        x, z = .42*cos(a), .42*sin(a)
        y, r = 8.22+.11*cos(i*3), .186+.022*sin(i*2)
        tint = [(149, 139, 55), (178, 136, 56), (117, 132, 40)][i%3]
        rings = []
        for h, size, shade in [(-.58, .92, .72), (.28, 1, 1.04), (.88, .68, .92)]:
            rings.append([s.point(x+r*size*cos(j*tau/6+a), y+h*r,
                                  z+r*size*sin(j*tau/6+a), tint, shade+.06*sin(j*2))
                          for j in range(6)])
        s.loft(rings, s.point(x, y-r*1.28, z, tint, .47),
               s.point(x*.8, y+r*1.44, z*.8, tint, .58))
    s.finish("trunk", "Palm fibre", .95)


def frond():
    s = Sculpture()
    spans = 19

    def blade(x, t, height, tint, light=1):
        arch = sin(pi*t)
        return s.point(x+.12*arch*t, 1.2*arch-1.65*t**1.9+height, 6.2*t, tint, light)

    # A raised golden midrib tapers down the curved leaf.
    spine = []
    for i in range(spans+1):
        t = i/spans
        r = .065-.057*t
        spine.append([blade(-r, t, 0, (78, 107, 37)), blade(0, t, r, (177, 170, 71)),
                      blade(r, t, 0, (86, 110, 41))])
        if i:
            prev, curr = spine[-2:]
            for k in (0, 1):
                s.faces.append((prev[k], curr[k], curr[k+1], prev[k+1]))

    for i in range(1, spans):
        t = (i+.5)/spans
        fullness = sin(pi*t)**.7
        for side in (-1, 1):
            ripple = sin(7.8*i + 1.9*side)
            w = fullness*(.91+.092*ripple)
            sweep = min(.7*(1-t), fullness*(.091+.01*side))
            green = (52+54*t, 98+46*t, 44+13*t)
            light = .99+.093*ripple
            # Each blade is creased, swept, then twisted down to a narrow tip.
            start, end = spine[i][side+1], spine[i+1][side+1]
            mid = t+.48*sweep
            a = blade(side*w*.59, mid-.34/spans, -.13*w, green, light)
            b = blade(side*w*.59, mid+.34/spans, -.19*w, green, light*.82)
            ridge = blade(side*w*.55, mid, -.063*w, green, light*1.17)
            tip = blade(side*w, t+sweep, -w*(.46+.105*ripple),
                        (100+44*t, 134+23*t, 50), light)
            for face in [(start, end, ridge), (start, ridge, a), (ridge, end, b),
                         (a, ridge, tip), (ridge, b, tip)]:
                s.faces.append(face if side == 1 else face[::-1])
    s.finish("frond", "Coconut leaf", .76)


def basalt():
    s = Sculpture()
    # Follow inclined bedding around all faces, including the underside.
    # Pinch two joints inward and leave a narrow quartz stringer above them.
    layers = [(-.8, .45), (-.73, .76), (-.59, .94), (-.42, .98), (-.37, .92),
              (-.33, .995), (-.12, 1), (.01, .99), (.054, .895), (.094, .975),
              (.19, .97), (.26, .94), (.28, .945), (.32, .95), (.51, .88),
              (.64, .77), (.71, .65), (.735, .35)]
    rows = []
    for k, (h, width) in enumerate(layers):
        row = []
        for i in range(23):
            a = tau*i/23+.043*sin(i*4.4)
            x, z = cos(a), sin(a)
            cut = max(1, (x+.31*z+.23*h)/.89, (-x+.24*h)/.88, (z-.14*x)/.825,
                      (-z+.17*x-.19*h)/.89, (.67*x-.66*z+.11*h)/.77)
            chip = exp(-9*((x-.61)**2+(z-.79)**2+(h-.33)**2))
            grain = sin(15*x+7*h)*cos(11*z-5*h)
            radius = width*(1/cut+.03*grain-.2*chip)
            x, z = radius*x, radius*z
            y = h-.225*x+.105*z+.034*sin(5*z+3*x)
            rust = (.5+.5*cos(5*x+2*z+grain)*sin(4*h-3*z))**2
            colour = (66+49*rust, 73+24*rust, 80+8*rust)
            if k == 12:
                colour = (126, 120, 108)
            shade = (1+.14*grain-.36*chip)*(.61 if k in (4, 8) else 1)
            row.append(s.point(x, y, z, colour, shade))
        rows.append(row)
    s.loft(rows, s.point(0, -.84, 0, (64, 67, 69)), s.point(0, .75, 0, (85, 88, 85)))
    s.finish("rock", "Coastal basalt", .92)


out = Path(sys.argv[sys.argv.index("--")+1]).resolve()
if out.suffix.lower() != ".glb" or out.exists():
    raise ValueError("Choose a fresh .glb output path")
out.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
palm()
frond()
basalt()
result = bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB",
                                   export_yup=True, export_animations=False)
if "FINISHED" not in result or not 0 < out.stat().st_size < 256*1024:
    raise RuntimeError("Invalid coastline export")
print(out, out.stat().st_size, "bytes")
