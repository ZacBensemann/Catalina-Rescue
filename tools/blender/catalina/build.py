"""Catalina service fittings. Pass a fresh GLB path after Blender's --."""
import json
from math import cos, sin, tau
from pathlib import Path
import random
import sys

import bpy
from mathutils import Vector as V


out = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
if out.suffix.lower() != '.glb' or out.exists():
    raise ValueError('Choose a fresh .glb path')
out.parent.mkdir(exist_ok=True, parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
rng = random.Random(1943)

# Work in Catalina.ts coordinates. Rotate the finished mesh into Blender space.
X, Y, Z = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))
vertices, faces, paints = [], [], []
black, rubber, gunmetal = 0x101920, 0x283238, 0x48585e
steel, worn, bright = 0x75868b, 0xa5b2af, 0xced1bf
brass, red, burnt, patina = 0xd7b568, 0xb74529, 0x734635, 0x8c6950


def ring(points, paint, scatter=.12):
    ids = []
    for p in points:
        ids.append(len(vertices))
        vertices.append((p.x, -p.z, p.y))
        tint = rng.uniform(1-scatter, 1+scatter)
        rgb = [((paint >> i) & 255) / 255 for i in (16, 8, 0)]
        paints.append(tuple(min(1, ((v+.055)/1.055)**2.4*tint) for v in rgb) + (1,))
    return ids


def loft(sections, cap_start=False, cap_end=True):
    # Rings face along travel. Reversing travel forms the inside of an opening.
    previous = None
    for points, paint in sections:
        ids = ring(points, paint)
        if previous is not None:
            for i in range(len(ids)):
                faces.append((previous[i-1], previous[i], ids[i], ids[i-1]))
        elif cap_start:
            faces.append(tuple(reversed(ids)))
        previous = ids
    if cap_end:
        faces.append(tuple(previous))


def turned(origin, axis, profile, sides=10, caps=(False, True)):
    n = axis.normalized()
    u = n.orthogonal().normalized()
    v = n.cross(u)
    circle = [u*cos(tau*i/sides)+v*sin(tau*i/sides) for i in range(sides)]
    loft([([origin+n*d+q*r for q in circle], c) for d, r, c in profile], *caps)


def beam(a, b, radius, paint, sides=6):
    turned(a, b-a, [(0, radius, paint), ((b-a).length, radius, paint)],
           sides, (True, True))


def radial_bank(side):
    origin = V((3.9*side, 3.24, -3.15))
    # The procedural band closes at .56 m forward. Leave that fallback
    # untouched and recess the baffle and fin roots inside the rolled lip.
    turned(origin, -Z, [(.577,.81,0x080f14),(.585,.67,black),(.58,.37,0x070b0d)], 28)
    turned(origin, -Z, [(.614,.287,rubber),(.636,.295,steel),
                         (.652,.269,gunmetal),(.66,.242,rubber)], 14, (False,False))
    for j in range(7):
        a = tau*(j+.5)/7
        R = X*cos(a)+Y*sin(a)
        T = Z.cross(R)
        # Front half of each barrel sweeps around the original cylinder.
        # Sink both sides into the baffle. Six thin fins catch the light
        # between blackened roots, with hotter bronze on the rocker heads.
        last = None
        def band(r, width, depth, color):
            nonlocal last
            points = [origin+R*r+T*(x*width)-Z*(.57+h*depth)
                      for x,h in ((1,0),(.8,.67),(0,1),(-.8,.67),(-1,0))]
            ids = ring(points,color,.23)
            if last:
                for i in range(4):
                    faces.append((last[i],ids[i],ids[i+1],last[i+1]))
            last = ids

        band(.249,.099,.074,black)
        for k in range(6):
            r = .31 + k*.059
            w = .128 + k*.004
            band(r,w-.018,.082,black)
            band(r+.013,w,.114,worn if k%2 else steel)
            band(r+.023,w,.113,steel if k%2 else gunmetal)
        band(.652,.137,.083,black)
        band(.681,.158,.11,patina)
        band(.749,.149,.092,gunmetal)
        band(.77,.117,.024,rubber)
        # Twin pushrod tubes flank the barrel. Their forward limit is
        # .721 m, short of the .742 m aft extent of the blade roots.
        for s in (-1,1):
            foot = origin+R*.226+T*(s*.058)-Z*.667
            head = origin+R*.695+T*(s*.096)-Z*.661
            mid = origin+R*.60+T*(s*.092)-Z*.703
            loft([([p+T*(w*cos(tau*i/3))+Z*(w*sin(tau*i/3)) for i in range(3)],c)
                  for p,w,c in ((foot,.015,gunmetal),(mid,.016,worn),(head,.018,brass))],
                 False,False)


def nacelle(side):
    center = V((3.9*side, 3.24, -3.15))
    # Ram intake. Lay the mouth just aft of the existing moving propeller
    # plane and finish the teardrop fairing inside the tapered nacelle.
    arch = [(-1,-.8), (-1,.3), (-.82,.8), (-.5,1), (.5,1),
            (.82,.8), (1,.3), (1,-.8)]
    def scoop(z, y, w, h):
        return [center+V((x*w, y+h*t, z)) for x, t in reversed(arch)]

    loft([(scoop(z,y,w,h), paint) for z,y,w,h,paint in [
        (-.19,.981,.177,.116,black), (-.363,.981,.185,.122,rubber),
        (-.38,.981,.198,.14,worn), (-.38,.981,.224,.162,bright),
        (-.326,.981,.242,.176,steel), (-.20,.986,.247,.168,gunmetal),
        (.27,.949,.231,.144,steel), (.56,.927,.184,.124,worn),
        (.84,.869,.126,.089,steel), (1.1,.785,.048,.045,gunmetal)
    ]], True)
    beam(center+V((0,.92,-.345)), center+V((0,1.12,-.345)), .014, worn)

    # Paired cowl catches between the painted nose band and the stock gills.
    for angle in (.36, .88, 2.26, 2.78, 3.58, 5.84):
        radial = X*cos(angle)+Y*sin(angle)
        p = center + .95*radial
        beam(p-Z*.119, p+Z*.196, .048, gunmetal)
        beam(p-Z*.065, p+Z*.057, .058, worn)
        turned(p+Z*.125, radial, [(.026,.038,rubber),(.06,.03,brass)], 6)

    # Vent strips taper with the fairing. Each slat has a worn rolled edge
    # above a dark recess, leaving the original livery visible between them.
    for j in range(5):
        z = 1.37+.14*j
        r = .806-(min(z,1.85)-1.31)*.178-max(0,z-1.85)*.257
        for sign in (-1, 1):
            angles = [tau/4+sign*a for a in (.18, .37, .56, .75)]
            def band(d, radius):
                return [center+V((radius*cos(a),radius*sin(a),z+d)) for a in angles]
            # Closed triangular section, extruded around the curved cowling.
            cross = [band(-.058,r-.009),band(.012,r+.06),
                     band(.043,r+.042),band(.055,r-.032)]
            loft([(list(row) if sign == -1 else list(reversed(row)), paint)
                  for row,paint in zip(zip(*cross), (steel,worn,steel,gunmetal))], True)

    # Route the stack out below the leading edge and turn it aft. A recessed
    # dark bore, heat-oxidised collar and flared lip surround each outlet.
    outlet = center + V((side*.944,-.573,1.19))
    beam(center+V((.69*side,-.265,.65)), outlet, .153, burnt, 10)
    axis = V((.13*side,-.15,1)).normalized()
    turned(outlet, axis, [
        (-.12,.16,burnt),(-.05,.186,patina),(.006,.184,worn),
        (.058,.165,burnt),(.30,.157,gunmetal),(.48,.179,patina),
        (.54,.195,burnt),(.56,.193,worn),(.56,.161,worn),
        (.515,.15,rubber),(.26,.126,black)
    ], 12, (True, True))
    # Louvres in the existing chin oil cooler.
    for i in range(4):
        p = center+V((0,-.974+.063*i,-.401))
        beam(p-X*.197,p+X*.197,.017,steel,5)


def fittings(side):
    # Forward quadratic and convex bevel of the centre airfoil in Catalina.ts.
    def skin(x, z):
        t = ((1.5**2+3*(z+3.2))**.5-1.5)/1.5
        h = .92*t-.62*t*t
        slope = (.92-1.24*t)/(1.5+1.5*t)
        normal = V((0,1,-slope)).normalized()
        return V((side*x,3.34+h,z))+.06*normal, normal

    # Fuel and service covers on either side of the anti-slip strip.
    # Clear of P-54 lettering, wing roundels and ScarMounts.ts coordinates.
    for x,z,scale in [(1.51,-1.71,1), (5.96,-2.18,.82)]:
        p,n = skin(x,z)
        turned(p,n,[(h*scale,r*scale,c) for h,r,c in [
            (-.056,.325,rubber),(.015,.325,rubber),(.027,.293,worn),
            (.029,.24,steel),(.028,.197,gunmetal),(.03,.148,rubber),
            (.047,.13,red),(.061,.11,red)
        ]], 16)
        beam(p+n*(.065*scale)-X*.084*scale,p+n*(.065*scale)+X*.084*scale,
             .018*scale, brass)
        for i in range(6):
            v = X*cos(tau*i/6)+n.cross(X)*sin(tau*i/6)
            turned(p+v*.263*scale,n,[(.022*scale,.017,rubber),(.038*scale,.014,bright)],5)

    # Wing V-strut saddles with double ferrules and exposed clevis pins.
    direction = V((side*sin(.96),cos(.96),0))
    front, rear = [V((side*3.45,1.88,z)) for z in (-2.15,-.05)]
    for middle in (front,rear):
        for sign in (-1,1):
            turned(middle, direction*sign, [
                (1.89,.081,gunmetal),(1.925,.113,steel),(1.99,.115,worn),
                (2.018,.097,gunmetal),(2.18,.102,steel),(2.22,.135,worn),
                (2.34,.148,gunmetal),(2.55,.211,steel),(2.69,.231,gunmetal)
            ],8)
            p = middle+direction*(sign*2.369)
            beam(p-Z*.174,p+Z*.174,.062,brass)
    for sign in (-1,1):
        a,b = front+direction*sign*2.24,rear-direction*sign*2.24
        beam(a,b,.014,gunmetal,4)
        for end,other in [(a,b),(b,a)]:
            turned(end,other-end,[(.1,.026,rubber),(.155,.038,worn),
                   (.34,.036,steel),(.38,.017,gunmetal)],6)


for side in (-1,1):
    nacelle(side)
    fittings(side)
for side in (-1,1):
    radial_bank(side)

mesh = bpy.data.meshes.new('CatalinaFittings')
mesh.from_pydata(vertices, [], faces)
mesh.update()
assert not mesh.validate()
assert all(p.area > 1e-9 for p in mesh.polygons)
layer = mesh.color_attributes.new(name='Patina', type='BYTE_COLOR', domain='POINT')
for sample, rgba in zip(layer.data, paints):
    sample.color = rgba
mesh.color_attributes.active_color = layer
obj = bpy.data.objects.new(mesh.name, mesh)
bpy.context.collection.objects.link(obj)
obj.select_set(True)
bpy.context.view_layer.objects.active = obj
metal = bpy.data.materials.new('WeatheredAlloy')
metal.use_nodes = True
shader = metal.node_tree.nodes.get('Principled BSDF')
shader.inputs['Metallic'].default_value = .39
shader.inputs['Roughness'].default_value = .53
paint = metal.node_tree.nodes.new('ShaderNodeVertexColor')
paint.layer_name = layer.name
metal.node_tree.links.new(paint.outputs['Color'], shader.inputs['Base Color'])
mesh.materials.append(metal)

assert len(mesh.loop_triangles) <= 8500, len(mesh.loop_triangles)
bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', use_selection=True,
                          export_yup=True, export_vertex_color='ACTIVE')
raw = out.read_bytes()
doc = json.loads(raw[20:20+int.from_bytes(raw[12:16], 'little')])
primitive, = doc['meshes'][0]['primitives']
assert 'COLOR_0' in primitive['attributes']
position = doc['accessors'][primitive['attributes']['POSITION']]
print(obj.name, len(raw), 'bytes', len(mesh.loop_triangles), 'triangles',
      position['min'], position['max'])
