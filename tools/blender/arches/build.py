"""Wind-pruned littoral trees, fractured basalt and etched karst, in metres."""
import sys
from math import cos, sin, tau
from pathlib import Path
from random import Random

import bpy
from mathutils import Vector

out = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
if out.exists() or out.suffix != ".glb":
    raise ValueError("Supply a fresh GLB path")
out.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
paint = bpy.data.materials.new("SaltScrub")
paint.use_nodes = True
shader = paint.node_tree.nodes.get("Principled BSDF")
shader.inputs["Roughness"].default_value = .96
color = paint.node_tree.nodes.new("ShaderNodeVertexColor")
color.layer_name = "Pigment"
paint.node_tree.links.new(color.outputs["Color"], shader.inputs["Base Color"])
paint.use_backface_culling = False


def summit(name, offset, basalt):
    rand = Random(781 if basalt else 441).uniform
    verts, colors, faces = [], [], []

    def point(p, tint, light=1):
        verts.append(p)
        colors.append(tuple(light*c for c in tint)+(1.,))
        return len(verts)-1

    def bridge(a, b, n):
        for i in range(n):
            j = (i+1) % n
            faces.extend([(a+i, a+j, b+i), (a+j, b+j, b+i)])

    def lid(ring, n):
        for i in range(1, n-1):
            faces.append((ring, ring+i, ring+i+1))

    moss = (.134, .215, .043)
    stone = (.116, .134, .149) if basalt else (.246, .222, .152)

    def tooth(x, y, r, h):
        n = 6 if basalt else 7
        phase, tilt = rand(-.2, .2), rand(-.23, .23)
        sides = [(i*tau/n+phase, rand(.87, 1.12), rand(.65, 1.18)) for i in range(n)]
        # A deeply embedded root, mineral seam, broken lip and moss cap.
        layers = [(-19, 1.12, .46), (h*.3, 1, .73), (h*.69, .92 if basalt else .71, .93),
                  (h-.9, .94 if basalt else .84, 1.23), (h, .81 if basalt else .61, 1)]
        for k, (z, size, value) in enumerate(layers):
            start = len(verts)
            for a, width, shade in sides:
                d = r*size*width*rand(.97, 1.03)
                height = z+tilt*d*cos(a)+rand(-.22, .22)
                point((x+d*cos(a)+.12*(z-h), y+d*sin(a), height),
                      moss if k == 4 else stone, shade*value)
            if k:
                bridge(start-n, start, n)
        lid(start, n)

    tooth(0, 0, 7, 12)
    for i, h in enumerate([8, 6, 10, 5, 7]):
        a = i*tau/5+.33
        tooth(7*cos(a), 7*sin(a), rand(3, 4.2), h)

    def branch(path):
        bark = (.105, .069, .036)
        for k, (x, y, z, r) in enumerate(path):
            base = len(verts)
            for i in range(5):
                a = i*tau/5
                point((x+r*cos(a), y+r*sin(a), z), bark, .9+.42*cos(a))
            if k:
                bridge(base-5, base, 5)

    def leaves(x, y, z, r):
        # Flattened windward crowns, jade in shade and yellow-green at tips.
        low = point((x-.23*r, y, z-.47*r), (.012, .055, .036))
        for k in range(2):
            for i in range(6):
                a = tau*i/6+.21*k
                width = rand(.83, 1.18)*(1-.34*k)*r
                point((x+width*cos(a)+.26*k*r, y+.78*width*sin(a),
                       z+r*(.46*k+rand(-.17, .14))),
                      (.143, .275, .058) if k else (.026, .111, .051), rand(.76, 1.27))
        bridge(low+1, low+7, 6)
        tip = point((x+.35*r, y, z+.6*r), (.243, .36, .068))
        for i in range(6):
            j = (i+1) % 6
            faces.extend([(low, low+j+1, low+i+1), (tip, low+i+7, low+j+7)])

    branch([(-2, 0, 10, 1.6), (-1, 0, 15, .94), (-1.8, .2, 18, .78),
            (2, 0, 21, .57), (4, .1, 25, .27)])
    branch([(-1.8, .2, 17.8, .63), (-5, 1, 19, .47), (-6, 1, 22, .2)])
    branch([(-1, 0, 15, .77), (4, -1, 17, .55), (8, -2, 21, .27)])
    branch([(1.7, 0, 20.8, .51), (3, 3, 22, .32), (7, 4, 23, .16)])
    for clump in [(-6, 1, 22, 4.2), (-2, 1, 23.4, 4), (4, 0, 25, 5.8),
                  (8, -2, 21, 5), (7, 4, 23, 4), (0, -2, 23, 4.1),
                  (3, 1, 12.3, 3.8), (-4, -2, 12, 3)]:
        leaves(*clump)

    for root in [Vector((1, -3, 11)), Vector((-3, 2, 11)), Vector((4, 1, 11))]:
        for i in range(7):
            a = tau*i/7+rand(-.17, .17)
            direction = Vector((cos(a), sin(a), 0))
            across = Vector((-sin(a), cos(a), 0))
            mid = root+direction*2+Vector((0, 0, rand(2, 4)))
            base = point(root, (.017, .073, .028))
            point(mid-.66*across, moss)
            point(mid+Vector((0, 0, .42)), (.29, .39, .063))
            point(mid+.66*across, moss)
            point(mid+direction*rand(2, 3)+Vector((0, 0, rand(-1, 1))), (.16, .28, .08))
            faces.extend((base+i, base+j, base+k) for i,j,k in
                         [(0,1,2), (0,2,3), (2,1,4), (3,2,4)])

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    attr = mesh.color_attributes.new("Pigment", "FLOAT_COLOR", "POINT")
    for sample, rgba in zip(attr.data, colors):
        sample.color = rgba
    mesh.materials.append(paint)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location.x = offset  # Separated in preview. Runtime sets each summit position.
    print(name, len(faces), "triangles")
    return len(faces)


count = summit("Basalt", -17, True)+summit("Karst", 17, False)
assert count <= 1500
result = bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB", export_yup=True)
assert "FINISHED" in result and out.read_bytes()[:4] == b"glTF"
print(out, out.stat().st_size)
