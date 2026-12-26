"""Orbital Frontier 3D v2 — stylish Blender assets (Shattered Orbit).

Run from the repository root with Blender 4.x:
    blender -b -t 4 --python-exit-code 1 -P tools/models_v2.py
(or open the script in Blender's Scripting workspace and Run Script.)

Builds chunky, cel-bright, production-style low-poly assets with REAL PBR
materials (metallic/roughness, coat/clearcoat, emission) and exports:
    web/frontier-v2.glb      (loaded by game/src/game.js when present)
    blender/FrontierV2.blend (editable source)

Assets (node names): VXShip, RiftShip, OrbitalGate, BlossomTree, LanternPylon, SkyTower
All ships face +X in Blender space (glTF exporter converts Z-up to Y-up).
"""
import bpy as b
import math as m
import os
from mathutils import Vector

b.ops.wm.read_factory_settings(use_empty=True)
s = b.context.scene
s.render.engine = 'CYCLES'
s.cycles.samples = 16
s.cycles.use_denoising = False
s.world = b.data.worlds.new("Indigo bounce")
s.world.color = (.16, .2, .38)
s.view_settings.look = 'AgX - Medium High Contrast'


def mat(name, c, rough=.5, metal=0.0, emit=(0, 0, 0), estr=0.0, coat=0.0):
    a = b.data.materials.new(name)
    a.use_nodes = True
    p = a.node_tree.nodes.get('Principled BSDF').inputs
    p['Base Color'].default_value = (*c, 1)
    p['Roughness'].default_value = rough
    p['Metallic'].default_value = metal
    if 'Coat Weight' in p:
        p['Coat Weight'].default_value = coat
        p['Coat Roughness'].default_value = .25
    if 'Emission Color' in p:
        p['Emission Color'].default_value = (*emit, 1)
        p['Emission Strength'].default_value = estr
    elif 'Emission' in p:
        p['Emission'].default_value = (*emit, 1)
    return a


# --- palette: bold cel-bright (ivory/orange hero ship, gunmetal/red enemy) ---
ivory = mat('VX Ivory Paint', (.93, .86, .72), .32, .15, coat=1.0)
hero_orange = mat('VX Signal Orange', (1.0, .42, .1), .38, .1, coat=.8)
hero_navy = mat('VX Navy', (.1, .16, .38), .42, .3, coat=.6)
cockpit = mat('Cockpit Glass', (.02, .1, .2), .08, .9, coat=1.0)
engine_glow = mat('Engine Cyan', (.01, .2, .3), .3, 0, (.1, .8, 1.0), 6.0)
gunmetal = mat('Rift Gunmetal', (.16, .19, .27), .45, .65)
rift_red = mat('Rift Crimson', (.72, .08, .12), .4, .3, coat=.5)
rift_eye = mat('Rift Eye', (.2, .01, .01), .25, .2, (1.0, .12, .08), 7.0)
gate_wood = mat('Gate Lacquer Navy', (.08, .14, .34), .5, .15, coat=.5)
gate_gold = mat('Gate Gold Trim', (1.0, .62, .16), .3, .85)
lantern = mat('Lantern Warm', (.4, .16, .02), .5, 0, (1.0, .55, .18), 5.0)
trunk_mat = mat('Trunk Bark', (.3, .18, .1), .9, 0)
blossom_a = mat('Blossom Pink', (.98, .55, .72), .85, 0)
blossom_b = mat('Blossom Soft', (1.0, .75, .85), .9, 0)
blossom_c = mat('Blossom Deep', (.9, .35, .6), .85, 0)
pylon_dark = mat('Pylon Iron', (.12, .14, .2), .5, .6)
tower_wall = mat('SkyTower Panel', (.32, .3, .44), .75, .05)
tower_trim = mat('SkyTower Trim', (1.0, .62, .2), .45, .3, (1.0, .5, .12), .6)
window_lit = mat('Window Lit', (.2, .12, .02), .4, .1, (1.0, .7, .3), 3.5)

roots = []
ORIGINALS = []


def new_root(name, loc):
    b.ops.object.empty_add(location=loc)
    r = b.context.object
    r.name = name
    roots.append(r)
    return r


def finish(o, material, root, bevel=.03):
    if material:
        o.data.materials.append(material)
    o.parent = root
    if bevel:
        mod = o.modifiers.new('Edge soft', 'BEVEL')
        mod.width = bevel
        mod.segments = 1
        o.modifiers.new('Plate normals', 'WEIGHTED_NORMAL')
    ORIGINALS.append(o)
    return o


def box(root, loc, dims, material, rot=(0, 0, 0), bevel=.03):
    b.ops.mesh.primitive_cube_add(location=loc, rotation=rot)
    o = b.context.object
    o.dimensions = dims
    b.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(o, material, root, bevel)


def cyl(root, loc, r1, r2, depth, material, rot=(0, 0, 0), verts=14, bevel=.02):
    b.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth,
                                  location=loc, rotation=rot)
    o = b.context.object
    b.ops.object.shade_smooth()
    return finish(o, material, root, bevel)


def ball(root, loc, scale, material, seg=18, smooth=True):
    b.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=max(8, seg // 2), location=loc)
    o = b.context.object
    o.scale = scale
    b.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if smooth:
        b.ops.object.shade_smooth()
    return finish(o, material, root, 0)


def ico(root, loc, r, material, scale=(1, 1, 1)):
    b.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=r, location=loc)
    o = b.context.object
    o.scale = scale
    b.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(o, material, root, 0)


# ---------------------------------------------------------------- VXShip ----
def build_vx_ship(root):
    # fuselage (nose +X), chunky cel proportions
    box(root, (0, 0, 1.0), (3.6, 1.15, .95), ivory, bevel=.14)
    cyl(root, (2.1, 0, 1.0), .18, .52, 1.15, hero_orange, rot=(0, m.pi / 2, 0), verts=12, bevel=.04)
    box(root, (.4, 0, 1.52), (1.9, .78, .14), hero_orange, bevel=.05)          # spine stripe
    ball(root, (.75, 0, 1.5), (.95, .48, .42), cockpit)                        # canopy
    for sd in (-1, 1):
        wing = box(root, (-.7, sd * 1.75, .95), (2.3, 2.5, .16), ivory, rot=(0, 0, sd * -.28), bevel=.06)
        box(root, (-1.55, sd * 2.95, .95), (.85, .5, .2), hero_orange, rot=(0, 0, sd * -.28), bevel=.05)
        eng = cyl(root, (-1.9, sd * .78, 1.05), .34, .3, 1.35, hero_navy, rot=(0, m.pi / 2, 0), verts=14)
        cyl(root, (-2.6, sd * .78, 1.05), .3, .3, .1, engine_glow, rot=(0, m.pi / 2, 0), verts=14, bevel=0)
        cyl(root, (-1.35, sd * .78, 1.05), .37, .37, .3, hero_orange, rot=(0, m.pi / 2, 0), verts=14)
        cyl(root, (.2, sd * .62, .55), .07, .07, 2.4, hero_navy, rot=(0, m.pi / 2, 0), verts=8, bevel=0)  # skid
        box(root, (1.5, sd * .3, 1.28), (.7, .16, .1), engine_glow, bevel=0)    # running lights
    box(root, (-1.75, 0, 1.75), (1.15, .14, .95), hero_orange, rot=(0, -.3, 0), bevel=.05)  # tail fin
    box(root, (-1.75, 0, 2.18), (1.0, .16, .16), hero_navy, rot=(0, -.3, 0), bevel=.03)
    cyl(root, (-1.95, 0, 1.35), .16, .2, .5, engine_glow, rot=(0, m.pi / 2, 0), verts=12, bevel=0)


# ---------------------------------------------------------------- RiftShip --
def build_rift_ship(root):
    box(root, (0, 0, 1.0), (3.4, 1.0, .8), gunmetal, bevel=.08)
    cyl(root, (1.95, 0, 1.0), .02, .46, 1.1, rift_red, rot=(0, m.pi / 2, 0), verts=4, bevel=.02)
    eye = ball(root, (1.35, 0, 1.12), (.3, .34, .3), rift_eye, seg=12)
    for sd in (-1, 1):
        box(root, (-.55, sd * 1.85, .9), (2.6, 2.2, .13), gunmetal, rot=(0, 0, sd * .42), bevel=.04)
        tip = box(root, (-1.5, sd * 3.0, .9), (.7, .34, .17), rift_eye, rot=(0, 0, sd * .42), bevel=.02)
        cyl(root, (-1.75, sd * .55, 1.0), .3, .26, 1.2, gunmetal, rot=(0, m.pi / 2, 0), verts=12)
        cyl(root, (-2.38, sd * .55, 1.0), .25, .25, .1, rift_eye, rot=(0, m.pi / 2, 0), verts=12, bevel=0)
        horn = cyl(root, (1.15, sd * .55, 1.45), .01, .12, .9, rift_red, rot=(0, .5, sd * -.6), verts=8, bevel=0)
    box(root, (-1.6, 0, 1.7), (1.2, .13, .9), rift_red, rot=(0, -.35, 0), bevel=.04)
    ball(root, (-1.9, 0, 1.28), (.24, .24, .24), rift_eye, seg=10)


# ---------------------------------------------------------------- OrbitalGate
def build_gate(root):
    for sd in (-1, 1):
        cyl(root, (sd * 3.4, 0, 3.6), .62, .44, 7.2, gate_wood, verts=10, bevel=.04)
        cyl(root, (sd * 3.4, 0, .5), .85, 1.0, 1.0, gate_gold, verts=10, bevel=.03)
        cyl(root, (sd * 3.4, 0, 6.9), .5, .46, .35, gate_gold, verts=10, bevel=.02)
        ball(root, (sd * 3.4, 0, 7.45), (.34, .34, .34), lantern, seg=12)
    # curved top lintel from 5 segments
    for i in range(5):
        t = (i - 2) / 2.0
        x = t * 3.55
        z = 8.15 - abs(t) * .55
        box(root, (x, 0, z), (2.0, .62, .62), gate_wood, rot=(0, t * -.14, 0), bevel=.08)
    box(root, (0, 0, 7.25), (8.3, .5, .5), gate_gold, bevel=.06)              # gold beam
    box(root, (0, 0, 6.55), (7.4, .4, .4), gate_wood, bevel=.05)              # lower beam
    # emblem ring + hanging lanterns
    b.ops.mesh.primitive_torus_add(major_radius=1.05, minor_radius=.14, major_segments=28,
                                   minor_segments=8, location=(0, 0, 5.35))
    finish(b.context.object, gate_gold, root, 0)
    ball(root, (0, 0, 5.35), (.34, .34, .34), lantern, seg=12)
    for x in (-2.4, 0, 2.4):
        cyl(root, (x, 0, 6.35), .03, .03, .5, pylon_dark, verts=6, bevel=0)
        ball(root, (x, 0, 5.95), (.42, .42, .5), lantern, seg=12)


# ---------------------------------------------------------------- BlossomTree
def build_tree(root, seed=5):
    import random
    rng = random.Random(seed)
    cyl(root, (0, 0, 1.1), .42, .26, 2.2, trunk_mat, rot=(.06, .1, 0), verts=8, bevel=.03)
    cyl(root, (.35, .2, 2.6), .2, .1, 1.7, trunk_mat, rot=(.5, -.35, 0), verts=8, bevel=.02)
    cyl(root, (-.3, -.15, 2.5), .18, .09, 1.5, trunk_mat, rot=(-.45, .4, 0), verts=8, bevel=.02)
    mats = [blossom_a, blossom_b, blossom_c]
    blobs = [(0, 0, 3.9, 1.9), (1.3, .7, 3.3, 1.3), (-1.25, -.6, 3.4, 1.35),
             (.7, -1.1, 3.15, 1.1), (-.8, 1.1, 3.2, 1.15), (0, 0, 4.7, 1.25)]
    for (x, y, z, r) in blobs:
        ico(root, (x, y, z), r, mats[rng.randrange(3)], scale=(1, 1, .78))
    for i in range(7):  # fallen petal mounds at base
        a = rng.uniform(0, m.tau)
        ico(root, (m.cos(a) * rng.uniform(.8, 2.0), m.sin(a) * rng.uniform(.8, 2.0), .12),
            rng.uniform(.18, .34), mats[rng.randrange(3)], scale=(1, 1, .4))


# ---------------------------------------------------------------- LanternPylon
def build_pylon(root):
    cyl(root, (0, 0, .35), .55, .75, .7, pylon_dark, verts=10, bevel=.03)
    cyl(root, (0, 0, 2.2), .14, .18, 3.2, pylon_dark, verts=8, bevel=.02)
    for i, z in enumerate((1.7, 2.7, 3.7)):
        box(root, (0, 0, z), (.85, .85, .8), lantern, bevel=.1)
        box(root, (0, 0, z + .48), (1.0, 1.0, .14), pylon_dark, bevel=.03)
        box(root, (0, 0, z - .48), (1.0, 1.0, .14), pylon_dark, bevel=.03)
    cyl(root, (0, 0, 4.45), .02, .16, .6, gate_gold, verts=8, bevel=0)
    ball(root, (0, 0, 4.85), (.17, .17, .17), lantern, seg=10)


# ---------------------------------------------------------------- SkyTower --
def build_tower(root):
    cyl(root, (0, 0, 7), 4.6, 3.1, 14, tower_wall, verts=8, bevel=.06)
    for z in (2.5, 6.5, 10.5):
        cyl(root, (0, 0, z), 4.45 - (z - 2.5) * .09, 4.3 - (z - 2.5) * .09, .5, tower_trim, verts=8, bevel=.02)
    cyl(root, (0, 0, 15.2), .05, 1.5, 2.6, gate_gold, verts=8, bevel=.02)
    ball(root, (0, 0, 16.7), (.4, .4, .4), window_lit, seg=12)
    import random
    rng = random.Random(23)
    for i in range(26):  # lit window panes on two faces
        side = rng.choice((-1, 1))
        a = rng.uniform(-.6, .6)
        z = rng.uniform(2, 12)
        r = 4.55 - (z - 2) * .105
        box(root, (m.sin(a) * r, side * m.cos(a) * r, z), (.5, .12, .8), window_lit,
            rot=(0, 0, -a), bevel=0)


builders = [
    ('VXShip', build_vx_ship, (0, 0, 0)),
    ('RiftShip', build_rift_ship, (14, 0, 0)),
    ('OrbitalGate', build_gate, (28, 0, 0)),
    ('BlossomTree', build_tree, (42, 0, 0)),
    ('LanternPylon', build_pylon, (54, 0, 0)),
    ('SkyTower', build_tower, (68, 0, 0)),
]
models = []
for name, fn, loc in builders:
    root = new_root(name, loc)
    fn(root)
    models.append(root)
    b.context.view_layer.update()
    print(name, 'children:', len(root.children), flush=True)

b.ops.wm.save_as_mainfile(filepath=os.path.abspath('blender/FrontierV2.blend'), compress=True)
b.ops.object.select_all(action='DESELECT')
for r in models:
    r.select_set(True)
b.ops.export_scene.gltf(filepath=os.path.abspath('web/frontier-v2.glb'),
                        export_format='GLB', use_selection=True,
                        export_yup=True, export_apply=False)
print('Wrote web/frontier-v2.glb and blender/FrontierV2.blend', flush=True)
