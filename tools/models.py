"""Build editable Blender models and a batched GLB. Run from repository root."""
import bpy as b, math as m, os
from mathutils import Vector
b.ops.wm.read_factory_settings(use_empty=True)
s=b.context.scene
s.render.engine='CYCLES'
s.cycles.samples=14
s.cycles.use_denoising=False
s.render.film_transparent=True
s.render.resolution_percentage=100
s.world=b.data.worlds.new("Indigo bounce")
s.world.color=(.24,.32,.53)
s.view_settings.look='AgX - Medium High Contrast'
def mat(name,c,metal=.4,glow=0):
    a=b.data.materials.new(name)
    a.use_nodes=True
    p=a.node_tree.nodes.get('Principled BSDF').inputs
    p['Base Color'].default_value=(*c,1)
    p['Metallic'].default_value=metal
    p['Roughness'].default_value=.26
    p['Coat Weight'].default_value=.45
    p['Emission Color'].default_value=(*c,1)
    p['Emission Strength'].default_value=glow
    return a
white=mat('Ceramic',(.96,.88,.74),.24)
black=mat('Titanium',(.045,.06,.095),.73)
glass=mat('Cockpit',(.018,.13,.23),.8)
gold=mat('Burnished copper',(.96,.25,.042),.65)
sea=mat('Skiff',(.02,.39,.42))
red=mat('Patrol',(.65,.024,.045))
ion=mat('Ion',(.035,.75,1),0,6)
fire=mat('Signal',(1,.21,.016),0,5)
def finish(o,a,bevel=.035):
    o.data.materials.append(a)
    o.parent=root
    if bevel:
        mod=o.modifiers.new('Chamfer','BEVEL')
        mod.width=bevel
        mod.segments=1
        o.modifiers.new('Plate normals','WEIGHTED_NORMAL')
    return o
def box(p,d,a,r=0):
    mesh=b.data.meshes.new(a.name)
    mesh.from_pydata([(i*d[0]/2,j*d[1]/2,k*d[2]/2) for i in [-1,1] for j in [-1,1] for k in [-1,1]],[],[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)])
    mesh.update()
    o=b.data.objects.new('Panel',mesh)
    s.collection.objects.link(o)
    o.location=p
    o.rotation_euler.z=r
    return finish(o,a)
def tube(x,y,z,r,length,a):
    b.ops.mesh.primitive_cylinder_add(vertices=12,radius=r,depth=length,location=(x,y,z),rotation=(0,m.pi/2,0))
    finish(b.context.object,a,.018)
def plate(poly,z,h,a):
    n=len(poly)
    v=[(x,y,t) for t in [z-h/2,z+h/2] for x,y in poly]
    f=[list(reversed(range(n))),list(range(n,n*2))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    mesh=b.data.meshes.new(a.name)
    mesh.from_pydata(v,[],f)
    o=b.data.objects.new('Panel',mesh)
    s.collection.objects.link(o)
    finish(o,a)
def pod(p,d,a):
    b.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10,location=p)
    o=b.context.object
    o.scale=d
    b.ops.object.shade_smooth()
    finish(o,a,0)
def ship(i):
    hull=[white,white,white,sea,gold,black][i]
    accent=red if i==5 else (white if i in (3,4) else gold)
    w=[2.35,2.8,3.15,1.52,1.63,1.87][i]
    plate([(-2,-.58),(1,-.52),(2.95,-.09),(2.95,.09),(1,.52),(-2,.58)],0,.51,black)
    for k in [-1,1]:
        def panel(points,z,h,a):
            plate([(x,k*y) for x,y in points[::k]],z,h,a)
        panel([(-1.84,.02),(2.89,.02),(2.21,.24),(.3,.66),(-1.76,.63)],.24,.24,hull)
        panel([(1.42,.018),(1.68,.018),(1.12,.48),(.81,.55)],.37,.04,accent)
        panel([(-1.6,.45),(1.63,.44),(-1.85,w),(-2.54,w),(-1.95,1.1)],.04,.17,black)
        panel([(-1.6,.43),(1.41,.47),(-1.88,w-.04),(-2.39,w-.04),(-1.83,1.14)],.136,.12,hull)
        panel([(-.02,.48),(.44,.48),(-2.05,w-.12),(-2.28,w-.12)],.20,.036,accent)
        box((-2.13,k*w,.07),(.89,.115,.24),accent)
        box((-1.72,k*w,.08),(.11,.12,.12),ion)
        for j in range(4):
            box((-.78-j*.15,k*1.15,.21),(.068,.3,.033),black,-k*.55)
        y=k*.776
        tube(-1.01,y,.24,.342,2.45,black)
        tube(-.68,y,.24,.367,1.55,hull)
        tube(-.28,y,.24,.377,.21,accent)
        tube(.103,y,.24,.28,.064,black)
        for j in range(4):
            tube(-1.59-j*.15,y,.24,.35-j*.014,.078,accent if j==0 else black)
        tube(-2.25,y,.24,.254,.085,ion if i!=5 else fire)
        tube(-2.3,y,.24,.16,.05,white)
        fin=box((-1.57,k*.86,.78),(.76,.09,.81),hull)
        fin.rotation_euler=(k*-.37,-.59,0)
        box((-1.77,k*.94,1.08),(.75,.092,.135),accent).rotation_euler=fin.rotation_euler
        if i in [1,2,5]:
            tube(-1,k*(w-.45),.19,.15,2.8,black)
            tube(-1,k*(w-.45),.19,.158,1.65,accent)
            tube(-2.42,k*(w-.45),.19,.11,.08,ion)
        if i==2:
            box((-.18,k*1.48,.2),(3.23,.24,.36),white)
    pod((.48,0,.37),(1.02,.467,.44),black)
    pod((.54,0,.399),(.89,.428,.444),glass)
    pod((-.11,0,.444),(.048,.353,.339),gold)
    box((-1.14,0,.39),(1.45,.72,.17),hull)
    for j in range(7):
        box((-.73-j*.123,0,.485),(.074,.48,.034),black)
    tube(-1.85,0,.08,.385,.62,black)
    tube(-2.18,0,.08,.31,.07,ion)
    if i==3:
        pod((.32,0,.51),(1.22,.68,.75),glass)
    if i==4:
        for j in range(5):
            box((-1.91+.62*j,0,.61),(.58,2.66,.94),gold if j%2 else white)
        box((1.84,0,.26),(1.34,1.48,1.1),black)
        box((2.5,0,.51),(.09,1.24,.22),ion)
def gate():
    for k in range(3):
        for j in range(19):
            t=(k*120+j*6)*m.pi/180
            def segment(r,z,d,a):
                box((r*m.cos(t),r*m.sin(t),z),d,a,t)
            segment(2.4,0,(.5,.24,.4),black)
            segment(2.4,.22,(.36,.23,.095),gold if j%3 else white)
            segment(2.1,.12,(.07,.219,.15),ion)
            if j==9:
                segment(2.45,.35,(.96,.47,.36),black)
                segment(2.45,.56,(.76,.12,.1),fire)

import random
rng = random.Random(17)
def pillar(x,y,z,r1,r2,h,a,n=8):
    b.ops.mesh.primitive_cone_add(vertices=n,radius1=r1,radius2=r2,depth=h,location=(x,y,z+h/2))
    return finish(b.context.object,a,0)

stone=mat('Ochre sandstone',(.68,.22,.11),.03)
sun=mat('Sandstone trim',(1,.61,.32),.05)
violet=mat('Midnight enamel',(.088,.071,.25))
lavender=mat('Amethyst',(.41,.18,.76))
jadite=mat('Malachite',(.016,.32,.26))
mint=mat('Salt crystal',(.19,.98,.66))
lilac=mat('Vesper',(.69,.30,1),0,3)

def tower(x,y,z,h,r,i):
    wall,trim,lamp=[(stone,sun,fire),(violet,lavender,lilac),(jadite,mint,ion)][i]
    pillar(x,y,z,r,r*.76,h*.59,wall)
    for t in [.16,.43,.56]:
        pillar(x,y,z+h*t,r*.98,r*.96,h*.02,trim)
    pillar(x,y,z+h*.58,r*.8,.08,h*.42,trim if i==2 else black,6)
    pillar(x,y,z+h*.92,.035,.012,h*.17,lamp,5)
    for j in range(5):
        angle=j*m.tau/5
        pillar(x+.81*r*m.cos(angle),y+.81*r*m.sin(angle),z+.22*h,.047,.025,h*.28,lamp,4)
    if i==1:
        for k in (-1,1):
            pillar(x+k*r,y,z+.19*h,.15*r,.01,.59*h,trim,5)

def province(i):
    wall,trim,lamp=[(stone,sun,fire),(violet,lavender,lilac),(jadite,mint,ion)][i]
    pillar(0,0,-4,.6,4.4,3.8,wall,10)
    pillar(0,0,-.2,4.5,4.5,.23,trim,12)
    pillar(0,0,.02,4,3.7,.43,wall,12)
    pillar(0,0,.43,3.7,3.7,.09,gold,12)
    tower(0,0,.5,[5,10,6][i],1.03,i)
    for j in range(13):
        a=m.tau*j/13
        x,y=2.85*m.cos(a),2.85*m.sin(a)
        h=rng.uniform(1.3,3.3)*(1+i*.22)
        if i==2:
            shard=pillar(x,y,.5,.63,0,h,mint if j%3 else sea,5)
            shard.rotation_euler.y=x*.09
        else:
            tower(x,y,.5,h,.36,i)
        pillar(x,y,-rng.uniform(3.5,5),.04,.62,3.75,wall,5)
    if i==0:
        for j in range(4):
            x=-5-2*j
            box((x,0,-.4),(2.1,.96,.41),trim)
            box((x-1,0,-2.6),(.32,.87,4.6),wall)
            for k in [-1,1]:
                box((x+k*.6,0,-.86),(.93,.89,.19),wall).rotation_euler.y=k*.76
            box((x-1,0,.35),(.18,.18,1.3),gold)
            box((x-1,-.21,.88),(.49,.07,.24),red)
    if i==1:
        for z in [4.3,5.6]:
            b.ops.mesh.primitive_torus_add(major_radius=2.2,minor_radius=.044,major_segments=48,minor_segments=5,location=(0,0,z))
            finish(b.context.object,gold,0)
    if i==2:
        for j in range(7):
            x,y=rng.uniform(-2,2),rng.uniform(-2,2)
            pillar(x,y,-7,.015,.06,4.5,ion,4)

def pilot(i):
    # Helmets share a visor socket. Each service has its own crest and mantle.
    shell=[white,lavender,black,sea,black,stone][i]
    mark=[gold,gold,red,fire,mint,white][i]
    pod((0,0,-1.06),(1.25,.62,.54),shell)
    pillar(0,0,-.86,.57,.86,.57,black)
    pillar(0,0,-.61,.78,.88,.12,mark)
    pod((0,0,.24),(.8,.72,.96),shell)
    pod((0,-.24,.19),(.79,.69,.65),black)
    pod((0,-.38,.22),(.73,.61,.48),glass)
    for k in [-1,1]:
        for x,rad,a in [(.73,.31,black),(.82,.24,mark),(.89,.135,ion)]:
            tube(k*x,-.04,.19,rad,.13,a)
        box((.28*k,-.94,.18),(.4,.045,.05),ion if i!=2 else fire).rotation_euler.y=-k*.23
        box((k*.95,-.04,-.91),(.51,.94,.27),mark).rotation_euler.y=k*.32
        if i in [1,2,3]:
            box((k*.65,0,.9),(.1,.19,[0,1.2,.6,.4][i]),mark).rotation_euler.y=k*.37
    if i in [0,2,5]:
        box((0,-.45,.9),(.18,.16,.56),mark).rotation_euler.x=-.64
    if i==3:
        for k in [-1,1]: pod((.31*k,-.58,.76),(.29,.23,.18),gold)
    if i==4:
        for z in [.6,.12,-.25]:
            pod((0,-.96,z),(.14,.1,.14),fire)
        b.ops.mesh.primitive_torus_add(major_radius=1.26,minor_radius=.046,major_segments=48,minor_segments=6,location=(0,.45,.24),rotation=(m.pi/2,0,0))
        finish(b.context.object,gold,0)

def rock():
    b.ops.mesh.primitive_ico_sphere_add(subdivisions=4,radius=1)
    o=b.context.object
    finish(o,black,0)
    shades=[mat('Basalt'+str(j),c,.07) for j,c in enumerate([
        (.088,.073,.14),(.18,.16,.26),(.32,.28,.36),(.51,.44,.41),(.68,.64,.62)])]
    for a in shades:o.data.materials.append(a)
    from mathutils.noise import noise
    for v in o.data.vertices:
        v.co*=.969+.028*noise(v.co*4)+rng.uniform(-.012,.012)
    for face in o.data.polygons:
        face.material_index=max(1,min(5,round(3+3*noise(face.center*3)+rng.uniform(-.6,.6))))

# Combine each object in local coordinates for the mobile renderer, keeping
# the procedural source as the editable construction history.
def batch(root):
    b.context.view_layer.update()
    graph=b.context.evaluated_depsgraph_get()
    vertices,faces,ids,mats=[],[],[],[]
    children=list(root.children)
    for o in children:
        evaluated=o.evaluated_get(graph)
        mesh=evaluated.data
        n=len(vertices)
        vertices.extend([evaluated.matrix_world@v.co for v in mesh.vertices])
        for f in mesh.polygons:
            a=o.data.materials[f.material_index]
            if a not in mats: mats.append(a)
            faces.append(tuple(n+i for i in f.vertices))
            ids.append(mats.index(a))

    originals.extend(children+[root])
    name=root.name
    root.name="Source"+name
    mesh=b.data.meshes.new(name)
    mesh.from_pydata(vertices,[],faces)
    for a in mats:mesh.materials.append(a)
    for f,i in zip(mesh.polygons,ids):f.material_index=i
    mesh.update()
    obj=b.data.objects.new(name,mesh)
    s.collection.objects.link(obj)
    return obj

names=['Finch','Meridian','Pathfinder','Skiff','Atlas','Patrol','Guardian','Moon','Sunstone','Nocturne','Lumen','Verrin','Jora','Cael','Lira','Astronomer','Taro']
models=[]
originals=[]
for i,name in enumerate(names):
    b.ops.object.empty_add()
    root=b.context.object
    root.name=name
    if i<6:
        ship(i)
        if i<3:
            # Split tail feathers and a warning chevron on the leading edge.
            for k in [-1,1]:
                box((-1.91,k*.88,1.11),(.53,.12,.079),red).rotation_euler.y=-.57
                box((.88,.27*k,.38),(.11,.24,.04),gold,-.68*k)
        if i==5:
            for k in [-1,1]:
                box((.51,k*1.24,.3),(3.46,.16,.23),red,-k*.21)
                box((.61,k*1.27,.38),(1.55,.065,.12),fire,-k*.21)
    elif i==6:gate()
    elif i==7:rock()
    elif i<11:province(i-8)
    else:pilot(i-11)
    obj=batch(root)
    obj.location=(10*(i%4),-14*(i//4),0)
    models.append(obj)
    print(name,len(obj.data.polygons),flush=True)
b.data.batch_remove(ids=originals)
b.ops.object.camera_add(location=(9,-59,45))
s.camera=b.context.object
s.camera.rotation_euler=(Vector((9,-23,0))-s.camera.location).to_track_quat('-Z','Y').to_euler()
s.camera.data.type='ORTHO'
s.camera.data.ortho_scale=82
b.ops.object.light_add(type='SUN',rotation=(.2,-.6,.4))
b.context.object.data.energy=3
b.ops.wm.save_as_mainfile(filepath=os.path.abspath('blender/Frontier.blend'),compress=True)
b.ops.object.select_all(action='DESELECT')
for o in models:o.select_set(True)
b.ops.export_scene.gltf(filepath=os.path.abspath('web/frontier.glb'),export_format='GLB',use_selection=True,export_animations=False,export_yup=True)
