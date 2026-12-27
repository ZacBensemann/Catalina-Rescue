"""Generate the articulated skydiver. Neutral stance in metres, facing +Y."""
from pathlib import Path
from math import sin, cos, pi, tau
import sys

import bpy
from mathutils import Vector

out = Path(sys.argv[sys.argv.index('--')+1]).resolve()
if out.exists() or out.suffix != '.glb':
    raise ValueError('Use a fresh .glb output')
out.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
fabric = bpy.data.materials.new('Ripstop')
fabric.use_nodes = True
shader = fabric.node_tree.nodes.get('Principled BSDF')
shader.inputs['Roughness'].default_value = .62
paint = fabric.node_tree.nodes.new('ShaderNodeVertexColor')
paint.layer_name = 'Paint'
fabric.node_tree.links.new(paint.outputs['Color'], shader.inputs['Base Color'])
ink, rubber, slate = 0x0e1928, 0x242d37, 0x465768
blue, sky, blaze, seam = 0x174766, 0x2d7291, 0xff5816, 0xb5370a
cream, metal, sun, glass = 0xffedc4, 0xb8cbd0, 0xffb91c, 0x134a5c
verts, faces, colors, smooth = [], [], [], []


def face(c, indices, soft=False):
    faces.append(indices)
    colors.append(tuple((((c >> i) & 255)/255.)**2.2 for i in (16, 8, 0))+(1.,))
    smooth.append(soft)


def part(name, pivot):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([Vector(v)-Vector(pivot) for v in verts], [], faces)
    mesh.update()
    attr = mesh.color_attributes.new('Paint', 'BYTE_COLOR', 'CORNER')
    for p, rgba, flag in zip(mesh.polygons, colors, smooth):
        p.use_smooth = flag
        for i in p.loop_indices:
            attr.data[i].color = rgba
    mesh.materials.append(fabric)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = pivot
    bpy.context.collection.objects.link(obj)
    for a in (verts, faces, colors, smooth):
        a.clear()


def loft(x, y, rings, n=14, square=1, soft=True):
    """Each ring gives height, half widths, band colour and optional fore shift."""
    def curve(v):
        return abs(v)**square * (1 if v >= 0 else -1)
    for k, (z, rx, ry, tint, *shift) in enumerate(rings):
        start = len(verts)
        for i in range(n):
            a = tau*(i+.5)/n
            verts.append((x+rx*curve(cos(a)), y+ry*curve(sin(a))+sum(shift), z))
        if not k:
            face(tint, tuple(reversed(range(start, start+n))))
        else:
            for i in range(n):
                a, b = start+i, start+(i+1)%n
                face(tint, (a-n, b-n, b, a), soft)
    face(tint, tuple(range(start, start+n)))


def oval(c, x, y, z, w, d, h, n=12):
    loft(x, y, [(z+h*sin(t), w*cos(t), d*cos(t), c)
                for t in (-1.48, -.88, -.4, .12, .69, 1.18, 1.48)], n)


def bar(c, a, b, width, depth):
    a, b = Vector(a), Vector(b)
    q = (b-a).to_track_quat('Z', 'Y')
    start = len(verts)
    for p in (a, b):
        for u, v in ((1, 1), (-1, 1), (-1, -1), (1, -1)):
            verts.append(p+q@Vector((width*u/2, depth*v/2, 0)))
    for f in ((0,3,2,1), (4,5,6,7), (0,1,5,4), (1,2,6,5), (2,3,7,6), (3,0,4,7)):
        face(c, tuple(start+i for i in f))


def panel(c, x, y, z, w, d, h):
    loft(x, y, [(z-h/2, w/2, d/2, c), (z+h/2, w/2, d/2, c)], 8, .23, False)


# Fitted waist, fuller ribcage, shoulder yoke and stand collar.
loft(0, 0, [(.895,.125,.083,ink), (.947,.173,.121,blue), (1.01,.176,.116,blue),
            (1.05,.17,.111,ink), (1.09,.165,.108,slate), (1.12,.16,.102,blue),
            (1.23,.168,.107,sky), (1.37,.203,.13,blue), (1.435,.216,.118,blaze),
            (1.487,.188,.094,blaze), (1.524,.096,.09,blue), (1.57,.076,.076,ink)], 20)
panel(ink, 0,.126,1.31,.02,.012,.3)
panel(rubber, 0,.132,1.348,.316,.021,.038)
panel(metal, .028,.148,1.348,.056,.012,.046)
panel(ink, .028,.156,1.348,.033,.006,.022)
panel(metal, 0,.119,1.063,.074,.018,.045)
# Tapered dual-compartment container, piping and diagonal closure flaps.
loft(0,-.155,[(1.018,.125,.064,ink),(1.057,.157,.101,rubber),
              (1.279,.175,.107,ink),(1.30,.17,.103,slate),(1.325,.174,.101,ink),
              (1.439,.163,.086,blue),(1.485,.124,.06,rubber)],16,.43)
panel(slate,0,-.258,1.17,.258,.017,.19)
panel(blue,0,-.269,1.17,.235,.012,.167)
for s in (-1,1):
    bar(ink,(s*.132,.118,1.08),(s*.145,.132,1.443),.021,.055)
    bar(ink,(s*.143,.133,1.43),(s*.162,.033,1.508),.052,.043)
    bar(rubber,(s*.158,.043,1.51),(s*.138,-.17,1.444),.063,.042)
    panel(metal,s*.15,.149,1.407,.065,.021,.061)
    panel(ink,s*.15,.161,1.407,.046,.01,.036)
    panel(sun if s>0 else blaze,s*.15,.169,1.407,.032,.009,.015)
    panel(slate,s*.201,0,1.47,.046,.064,.038)
    panel(metal,s*.21,0,1.48,.036,.053,.017)
    bar(blaze,(s*.13,-.264,1.262),(0,-.284,1.154),.041,.017)
    bar(cream,(s*.114,-.27,1.203),(0,-.285,1.113),.012,.009)
    bar(blaze,(s*.142,-.231,1.42),(0,-.268,1.324),.05,.019)
    bar(sun,(s*.115,-.24,1.446),(0,-.268,1.368),.015,.012)
    panel(ink,s*.16,-.222,1.2,.03,.027,.226)
    panel(cream,s*.16,-.239,1.21,.009,.006,.132)
    panel(rubber,s*.077,-.254,1.066,.061,.026,.037)
    panel(metal,s*.077,-.272,1.066,.043,.008,.019)
panel(ink,0,-.289,1.155,.055,.018,.052)
panel(metal,0,-.301,1.155,.027,.007,.022)
part('Rig',(0,0,1))

# Full-face helmet with brow, gasket, smoked shield and reflected sky strip.
loft(0,.01,[(1.536,.073,.091,ink),(1.574,.099,.126,rubber),(1.596,.111,.137,blaze),
            (1.688,.119,.138,ink),(1.729,.118,.13,blaze),(1.779,.095,.109,blaze),
            (1.81,.053,.063,sun),(1.818,.012,.018,sun)],20)
oval(ink,0,.092,1.68,.115,.078,.077,16)
oval(glass,0,.105,1.68,.109,.074,.063,16)
oval(0x6bb7cc,0,.146,1.709,.078,.028,.012)
panel(ink,0,-.119,1.666,.111,.013,.054)
for s in (-1,1):
    oval(rubber,s*.111,.007,1.655,.018,.048,.052)
    oval(metal,s*.125,.007,1.66,.009,.021,.021,8)
    bar(cream,(s*.031,-.127,1.69),(s*.023,-.101,1.778),.013,.013)
    bar(cream,(s*.022,-.104,1.774),(s*.017,-.034,1.817),.013,.013)
    panel(cream,s*.025,-.129,1.666,.027,.006,.013)
part('Helmet',(0,0,1.555))

for s, label in [(-1,'L'),(1,'R')]:
    x=s*.211
    loft(x,0,[(1.104,.044,.045,blue),(1.14,.063,.064,ink),(1.19,.073,.072,sky),
              (1.269,.07,.074,blue),(1.341,.079,.079,blue),(1.36,.08,.08,cream),
              (1.383,.084,.084,blaze),(1.432,.087,.087,blaze),(1.48,.064,.067,blaze),
              (1.505,.031,.04,blue)])
    oval(ink,x,-.047,1.149,.057,.028,.07)
    panel(blaze,x,-.073,1.267,.021,.01,.137)
    part('Arm'+label,(x,0,1.443))
    loft(x,0,[(.837,.038,.038,rubber),(.897,.049,.047,ink),(.922,.057,.055,blaze),
              (.944,.055,.054,sky),(.969,.062,.06,blue),(1.04,.075,.068,blue),
              (1.085,.076,.076,sky),(1.147,.06,.063,blue),(1.17,.042,.045,ink)])
    panel(blaze,x,-.065,1.031,.018,.009,.134)
    if s<0:
        panel(rubber,x,-.062,.984,.094,.036,.084)
        oval(metal,x,-.081,.984,.041,.012,.041)
        oval(cream,x,-.088,.984,.034,.009,.034)
        bar(ink,(x,-.099,.984),(x+.015,-.099,1.004),.005,.005)
    oval(rubber,x,0,.811,.048,.034,.067)
    oval(slate,x,-.026,.812,.041,.011,.041)
    for j in range(4):
        oval(ink,x+s*(j-1.5)*.021,.009,.752+.006*abs(j-1),.012,.022,.049-.004*abs(j-1),8)
    oval(ink,x-s*.04,.018,.794,.021,.024,.041,8)
    panel(sun,x,-.039,.815,.035,.005,.009)
    part('Glove'+label,(x,0,1.14))

    x=s*.098
    loft(x,0,[(.515,.062,.062,ink),(.57,.081,.084,rubber),(.635,.085,.094,blue),
              (.69,.092,.098,sky),(.813,.1,.117,blue),(.844,.103,.123,ink),
              (.891,.105,.123,rubber),(.965,.102,.12,blue),(1.03,.08,.089,blue)])
    panel(slate,x,-.12,.852,.09,.013,.047)
    panel(metal,x,-.129,.852,.051,.009,.024)
    panel(blaze,x,-.105,.746,.036,.022,.133)
    panel(ink,x+s*.088,0,.757,.038,.126,.149)
    panel(blaze,x+s*.11,0,.792,.011,.112,.023)
    oval(ink,x,.067,.577,.074,.043,.089)
    part('Thigh'+label,(x,0,1))
    loft(x,0,[(.103,.045,.056,ink),(.171,.066,.064,rubber),(.194,.067,.069,sky),
              (.217,.07,.069,blue),(.251,.067,.064,blue),(.384,.077,.084,sky,-.01),
              (.442,.081,.083,blue,-.01),(.473,.08,.082,blaze),(.484,.078,.08,cream),
              (.537,.072,.079,ink),(.595,.063,.062,rubber)])
    panel(blaze,x,-.087,.38,.022,.016,.121)
    part('Shin'+label,(x,0,.57))
    loft(x,.046,[(0,.064,.142,ink),(.021,.069,.144,ink),(.034,.07,.14,metal),
                 (.054,.068,.138,rubber),(.082,.065,.128,rubber),
                 (.112,.063,.096,ink,-.021),(.155,.063,.079,slate,-.04),
                 (.184,.064,.075,ink,-.045)],12,.58)
    for i in range(5):
        panel(rubber,x,.145-.049*i,.006,.115,.022,.012)
    for i in range(3):
        panel(cream,x,.131-.016*i,.105+.013*i,.073,.015,.012)
    panel(blaze,x,-.07,.091,.025,.013,.104)
    part('Boot'+label,(x,0,.13))

res=bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',export_yup=True)
assert 'FINISHED' in res
print(out,out.stat().st_size)
