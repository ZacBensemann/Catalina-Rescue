"""CV-47 exterior fittings. Run with run_blender.py build.py path/to/carrier.glb.

Use Carrier.ts ship coordinates in metres throughout. Leave the entire flight
deck, optical landing lights, wires, wind sleeve and movement to RecoveryDeck.
"""
from math import cos, sin, tau
from pathlib import Path
import sys

import bpy
from mathutils import Vector


bpy.ops.wm.read_factory_settings(use_empty=True)
vertices, faces, colours = [], [], []
ink, dark, navy, steel = 0x101E25, 0x253846, 0x445D6B, 0x728B96
rim, white, glass, brass = 0xADBDC0, 0xECE6CF, 0x153446, 0xECB046
red, safety, blue = 0xB72D25, 0xE8591A, 0x1D5080


def solid(points, sides, colour):
    start = len(vertices)
    # Three.js (x,y,z) to Blender Z-up. glTF's Y-up conversion reverses this.
    vertices.extend((x, -z, y) for x, y, z in points)
    for side in sides:
        faces.append(tuple(start + i for i in side))
        colours.append(colour)


def loft(base, top, colour, caps=True):
    n = len(base)
    sides = [(i, (i+1) % n, (i+1) % n+n, i+n) for i in range(n)]
    if caps:
        sides.extend((range(n-1, -1, -1), range(n, 2*n)))
    solid(base + top, sides, colour)


def box(colour, x, y, z, w, h, d):
    def ring(height):
        return [(x+i*w/2, height, z+j*d/2) for i,j in [(-1,1),(1,1),(1,-1),(-1,-1)]]
    loft(ring(y-h/2), ring(y+h/2), colour)


def spar(colour, a, b, radius=.07, sides=3, caps=False):
    axis = (Vector(b) - Vector(a)).normalized()
    u = axis.orthogonal().normalized() * radius
    v = axis.cross(u)
    offsets = [u*cos(i*tau/sides) + v*sin(i*tau/sides) for i in range(sides)]
    loft([Vector(a)+p for p in offsets], [Vector(b)+p for p in offsets], colour, caps)


def rail(a, b, count, height=.95):
    low = Vector(a)
    high = Vector(b)
    lift = Vector((0, height, 0))
    for i in range(count + 1):
        p = low.lerp(high, i/count)
        spar(steel, p, p+lift)
    for t in [.48, 1]:
        spar(rim, low+lift*t, high+lift*t, .052)


def tower():
    # Tapered four-legged foremast. The existing yardarms pass through
    # the centre. Keep the wind sleeve at (18,42.3,-28) unobstructed.
    corners = [(-1,1),(1,1),(1,-1),(-1,-1)]
    def post(i, y):
        x, z = corners[i % 4]
        r = 2.35 - (y-35.5)*.155
        return (16+x*r, y, -22+z*r)
    for i in range(4):
        spar(steel, post(i,35.5), post(i,47), .21, 5)
        for y in [35.5,39,43]:
            for j in [i, i+1]:
                spar(navy, post(j,y), post(2*i+1-j,int(y)+4), .105)
        spar(rim, post(i,43), (16+corners[i][0]*4.8,47,-22), .085)
    for y in [39,43,47]:
        r = post(1, y)[0]-16
        box(navy,16,y-.15,-22,2*r+.6,.24,2*r+.6)
    for x in [11,21]:
        spar(ink,(x,43,-22),(16,46.9,-22),.055)
        spar(ink,(x,39,-22),(16,42.9,-22),.055)
        spar(dark,(x,43,-22),(x,45,-22),.09,5)
        spar(red if x==11 else 0x41CC94,(x,45,-22),(x,45.48,-22),.2,6,True)
        # Halyards and two-colour signal hoists, leaning aft.
        for n in range(2):
            a = Vector((x+(16-x)*n*.18,43,-22))
            b = Vector((x+(16-x)*.23,28.4,-5-n*2.8))
            spar(ink,a,b,.047)
            for j,pair in enumerate([(red,white),(white,blue),(brass,red),(blue,white)]):
                t = .15+j*.119+n*.054
                for k,paint in enumerate(pair):
                    p = a.lerp(b,t+k*.035)
                    q = a.lerp(b,t+(k+1)*.035)
                    spar(paint,p,q,.035)
                    tail = Vector((.36,-.15,1.78))
                    loft([p,q,q+tail,p+tail], [v+Vector((-.04,0,0)) for v in
                         (p,q,q+tail,p+tail)], paint)
    # Radar screen above the forward bridge. Shallow parabolic sections
    # face the bow. Triangulated stand and feed projects from its centre.
    for side in [-1,1]:
        spar(navy,(16+side*1.7,35.68,-30),(16,38,-30),.18,5)
    spar(steel,(16,35.7,-30),(16,39,-30),.4,8,True)
    def antenna(x, y):
        return (16+x,y,-29.95-.079*x*x)
    for x in range(-4,5):
        spar(rim, antenna(x,38), antenna(x,41.1),.085)
        if x % 2 == 0:
            spar(navy,antenna(x,39.5),(16,38.25,-29.55),.105)
    for y in [38,39,40,41.1]:
        for x in range(-4,4,2):
            spar(steel,antenna(x,y),antenna(x+2,y),.098)
    for x in [-3,3]:
        spar(rim,antenna(x,39.5),(16,39.5,-33.3),.08)
    spar(dark,(16,39.5,-32.85),(16,39.5,-33.8),.26,6,True)


def island():
    # Uptakes and soot-black funnel grilles.
    for z in [0,6]:
        spar(navy,(16,36.96,z),(16,38,z),2.37,12,True)
        spar(ink,(16,37.99,z),(16,38.16,z),2.16,12,True)
        for dx in [-1.25,-.63,0,.63,1.25]:
            d = (4.42-dx*dx)**.5
            spar(dark,(16+dx,38.18,z-d),(16+dx,38.18,z+d),.095,4)
    for x in [12.85,19.15]:
        for z in [-2,3,8]:
            spar(steel,(x,27,z),(x,35.9,z),.27,6)
        rail((x,28.36,-8),(x,28.36,-3),3)
    # Aft control station, visible from short final. Recessed bridge glass,
    # gallery with knee braces, storm shutters, ladder and safety equipment.
    box(navy,16,25.4,15.8,6.5,2.35,3.4)
    box(glass,16,27.15,15.8,6.5,1.2,3.4)
    box(rim,16,27.85,15.8,7.2,.24,4.15)
    box(steel,16,24.14,16,9,.3,5)
    for i in range(6):
        box(rim,12.75+i*1.3,27.14,17.52,.1,1.24,.16)
    for x in [12,20]:
        spar(dark,(x,21.25,14.38),(x,24,18.3),.22,4)
        rail((x,24.25,14.45),(x,24.25,18.36),3)
        for z in [14.8,16.12,17.42]:
            box(rim,12.74 if x==12 else 19.26,27.16,z,.15,1.23,.11)
        spar(steel,(x,28.18,14),(x,32.6,14),.13,6)
        spar(dark,(x,32.35,14),(x,32.35,14.91),.52,8,True)
        spar(white,(x,32.35,14.91),(x,32.35,15),.44,8,True)
    rail((12,24.25,18.36),(20,24.25,18.36),6)
    for x in [13.15,18.85]:
        box(dark,x,20.94,14.52,1.6,2,.15)
        for i in range(5):
            box(steel,x,20.2+i*.36,14.67,1.58,.13,.26)
    for x in [15.57,16.43]:
        spar(rim,(x,18.23,14.83),(x,24,14.83),.086,5)
    for i in range(12):
        spar(steel,(15.57,18.65+i*.44,14.83),(16.43,18.65+i*.44,14.83))
    for x in [13.82,18.18]:
        for i in range(12):
            def point(j):
                a = j*tau/12
                return (x+.66*cos(a),25.37+.66*sin(a),17.65)
            spar(white if i%3==0 else safety,point(i),point(i+1),.165,5)
    # Bridge wing catwalks, signal lamps and rows of scuttles.
    for s in [-1,1]:
        x = 16+s*6.56
        box(navy,16+s*6,23.08,-22,1.55,.27,27.8)
        rail((x,23.2,-35.6),(x,23.2,-8.4),12)
        for z in range(-33,-8,6):
            spar(steel,(16+s*4,20.83,z),(x,23,z),.17,4)
        for z in range(-30,13,3):
            spar(ink,(16+s*3.96,21,z),(16+s*4.085,21,z),.38,7,True)
        for z in [-30,-13]:
            x = 16+s*5.22
            spar(steel,(x,31.8,z),(x,33,z),.15,6)
            spar(dark,(x,33,z),(x+s*.84,33,z),.61,8,True)
            spar(white,(x+s*.84,33,z),(x+s*.95,33,z),.5,8,True)


def galleries():
    for s in [-1,1]:
        for z in [-103,-76,-47,42,77,105]:
            x = s*19.5
            # Clipped gun tubs and cantilever supports under existing twins.
            for y,r,h,c in [(14.65,2.59,.77,navy),(15.42,2.68,.14,rim)]:
                spar(c,(x,y-.3,z),(x,y+h-.3,z),r,10,True)
            for dz in [-2.9,2.9]:
                spar(steel,(s*15,9,z+dz),(s*21.14,13.79,z+dz),.38,4)
            box(steel,s*20.57,15.94,z,1.1,.84,2.46)
        for start,end in [(-99,-80),(-72,-51),(-43,38),(46,73),(81,101)]:
            z = (start+end)*.5
            box(navy,s*19.67,14.59,z,1.65,.37,end-start)
            rail((s*20.37,14.77,start),(s*20.37,14.77,end),round((end-start)/4),1.13)
            for station in range(start+2,end,8):
                spar(steel,(s*15.3,11,station),(s*20.35,14.54,station),.25,4)
        # Whaleboats suspended under davits. The tapered hull has a dark
        # gunwale and three pale thwarts.
        for z in [-23,0,23]:
            def outline(y,w,l):
                return [(s*18.5+x*w, y, z+dz*l) for x,dz in
                        [(-.62,1),(.62,1),(1,.6),(1,-.48),(.55,-.84),
                         (0,-1),(-.55,-.84),(-1,-.48),(-1,.6)]]
            loft(outline(9.05,.85,4.55),outline(10.67,1.57,5.6),rim)
            loft(outline(10.68,1.59,5.61),outline(10.92,1.64,5.7),dark)
            for dz in [-3,3]:
                spar(navy,(s*16,13.47,z+dz),(s*19,13.47,z+dz),.17,4)
                spar(ink,(s*18.5,10.81,z+dz),(s*18.5,13.47,z+dz),.085)
            for dz in [-2.3,0,2.3]:
                box(steel,s*18.5,10.96,z+dz,3,.13,.55)


for build in (tower, island, galleries):
    build()
    print(build.__name__, sum(len(f)-2 for f in faces), "cumulative triangles")

mesh = bpy.data.meshes.new("Carrier fittings")
mesh.from_pydata(vertices, [], faces)
mesh.update()
assert not mesh.validate() and all(p.area > 0 for p in mesh.polygons)
paint = mesh.color_attributes.new(name="Paint",type='BYTE_COLOR',domain='CORNER')
for polygon, colour in zip(mesh.polygons,colours):
    rgba = [(colour >> shift & 255)/255 for shift in (16,8,0)] + [1]
    for index in polygon.loop_indices:
        paint.data[index].color_srgb = rgba
material = bpy.data.materials.new("Fleet enamel")
material.use_nodes = True
tree = material.node_tree
shader = next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED')
shader.inputs["Roughness"].default_value = .72
shader.inputs["Metallic"].default_value = .18
tint = tree.nodes.new("ShaderNodeVertexColor")
tint.layer_name = paint.name
tree.links.new(tint.outputs["Color"], shader.inputs["Base Color"])
mesh.materials.append(material)
obj = bpy.data.objects.new("Carrier fittings",mesh)
bpy.context.scene.collection.objects.link(obj)
obj.select_set(True)
bpy.context.view_layer.objects.active = obj
path = Path(sys.argv[sys.argv.index("--")+1]).resolve()
if path.exists() or path.suffix != ".glb":
    raise ValueError("Choose a fresh GLB path")
path.parent.mkdir(parents=True,exist_ok=True)
assert sum(len(f)-2 for f in faces) <= 8000
result = bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",
                                   use_selection=True,export_yup=True)
if "FINISHED" not in result:
    raise RuntimeError("Carrier export failed")
print(path,path.stat().st_size)
