"""Parts for the Ring Road campus (/rr), modelled in Blender (bpy 5.x as a Python module).

    python3 tools/blender/ringroad.py        # writes public/models/ringroad.glb

The bake places these with `kits` in data/rr/campus.json (prims ['kit', 'ringroad', part, x, y, z, rot, sx, sy, sz])
and src/world/props.js instances them. References are photos of the campus (2019-24) used only for shape:
- fin: the tall precast fins that clad BE Block, one per bay; 1 m tall, scaled to the building's height.
- cafe: the steel lattice canopy over the open-air cafe on BE Block's 13th-floor terrace, hexagon cells on posts.
- bridge: the enclosed footbridge over the gate road between MRD and Golden Jubilee Block; 1 m long, scaled to span.
- gate: the main gate on the service road, a white portal of two wall piers under a deep cantilevered slab, with a
  granite planter at its foot (Street View, Jan 2026). x runs across the road.
- skylight: 1 m of a glazed roof light, 1 m wide (scaled), as on Electrical (D) Block's roof (satellite).
- nets: a pair of cricket net lanes, 6.4 m wide and 22 m long, steel posts with netting on the sides, the middle
  and the top, open at the bowler's end, for the two concrete practice strips on the turf (satellite).

Frame of every part after export: +z is the part's front (out of the wall for a fin), y up, origin at the middle of
its footprint at floor level. Blender is Z-up and the glTF export turns Blender -Y into +z, so "front" here is -Y.
"""
import math, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import bpy, bmesh
from props import reset, mat, box, cyl, join, export


def fin(beige):
    # 22 cm thick, standing 55 cm proud of the wall, with a slight taper at the face.
    bm = bmesh.new()
    prof = [(-0.11, 0.0), (0.11, 0.0), (0.08, -0.55), (-0.08, -0.55)]
    lo = [bm.verts.new((x, y, 0.0)) for x, y in prof]
    hi = [bm.verts.new((x, y, 1.0)) for x, y in prof]
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((lo[i], lo[j], hi[j], hi[i]))
    bm.faces.new(lo[::-1]); bm.faces.new(hi)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('fin'); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new('fin', me); bpy.context.collection.objects.link(ob); me.materials.append(beige)
    for p in me.polygons: p.use_smooth = False
    return ob


def cafe(steel, deck):
    """An 18 x 10 m canopy of hexagon cells (1.3 m across the points) on a ring of posts, 3.4 m high."""
    W, D, H, R = 18.0, 10.0, 3.4, 0.75
    parts = [box('cafeDeck', (W, D, 0.08), (0, 0, 0.04), deck)]
    edges = set()
    dx, dy = math.sqrt(3) * R, 1.5 * R
    for row in range(-8, 9):
        for col in range(-12, 13):
            cx, cy = col * dx + (dx / 2 if row % 2 else 0), row * dy
            if abs(cx) > W / 2 - R or abs(cy) > D / 2 - R:
                continue
            corners = [(round(cx + R * math.cos(math.radians(30 + 60 * k)), 3), round(cy + R * math.sin(math.radians(30 + 60 * k)), 3)) for k in range(6)]
            for k in range(6):
                a, b = corners[k], corners[(k + 1) % 6]
                edges.add(tuple(sorted((a, b))))
    for i, (a, b) in enumerate(edges):
        mx, my, l = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, math.dist(a, b)
        parts.append(box(f'bar{i}', (l + 0.06, 0.06, 0.14), (mx, my, H), steel, rot=(0, 0, math.atan2(b[1] - a[1], b[0] - a[0]))))
    for x in (-W / 2 + 0.6, -W / 6, W / 6, W / 2 - 0.6):
        for y in (-D / 2 + 0.6, D / 2 - 0.6):
            parts.append(cyl(f'post{x}{y}', 0.07, 0.07, H, (x, y, H / 2), steel, 8))
    # Edge beam all round.
    for (sx, sy, lx, ly) in ((0, -D / 2 + 0.6, W - 1.0, 0.16), (0, D / 2 - 0.6, W - 1.0, 0.16), (-W / 2 + 0.6, 0, 0.16, D - 1.0), (W / 2 - 0.6, 0, 0.16, D - 1.0)):
        parts.append(box(f'beam{sx}{sy}', (lx, ly, 0.22), (sx, sy, H + 0.02), steel))
    return join('cafe', parts)


def bridge(frame, glass, slab):
    """1 m of a 3.6 m wide, 3.6 m tall glazed footbridge (x is along the span)."""
    L, W, H = 1.0, 3.6, 3.6
    parts = [
        box('floor', (L, W, 0.35), (0, 0, 0.175), slab),
        box('roof', (L, W + 0.3, 0.3), (0, 0, H - 0.15), slab),
        box('fasciaN', (L, 0.12, 0.9), (0, -W / 2, H - 0.45), frame),
        box('fasciaS', (L, 0.12, 0.9), (0, W / 2, H - 0.45), frame),
        box('sillN', (L, 0.12, 1.0), (0, -W / 2, 0.5), frame),
        box('sillS', (L, 0.12, 1.0), (0, W / 2, 0.5), frame),
        box('glassN', (L, 0.04, H - 1.9), (0, -W / 2, 1.0 + (H - 1.9) / 2), glass),
        box('glassS', (L, 0.04, H - 1.9), (0, W / 2, 1.0 + (H - 1.9) / 2), glass),
    ]
    return join('bridge', parts)


def gate(white, granite):
    span, depth, H = 12.0, 6.0, 7.2
    parts = []
    for sx in (-1, 1):
        parts.append(box(f'pier{sx}', (1.1, depth, H), (sx * (span / 2 + 0.55), 0, H / 2), white))
    parts.append(box('slab', (span + 6.0, depth + 1.0, 1.1), (1.0, 0, H + 0.55), white))
    parts.append(box('planter', (4.0, 1.2, 0.8), (span / 2 + 3.2, -depth / 2 - 0.2, 0.4), granite))
    parts.append(box('planterCap', (4.2, 1.4, 0.08), (span / 2 + 3.2, -depth / 2 - 0.2, 0.84), white))
    return join('gate', parts)


def skylight(frame, glass):
    parts = [box('kerb', (1.0, 1.0, 0.3), (0, 0, 0.15), frame)]
    bm = bmesh.new()
    v = [bm.verts.new(p) for p in ((-0.5, -0.45, 0.3), (0.5, -0.45, 0.3), (0.5, 0, 0.75), (-0.5, 0, 0.75),
                                   (-0.5, 0.45, 0.3), (0.5, 0.45, 0.3))]
    bm.faces.new((v[0], v[1], v[2], v[3])); bm.faces.new((v[3], v[2], v[5], v[4]))
    bm.faces.new((v[0], v[3], v[4])); bm.faces.new((v[1], v[5], v[2]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    from props import obj_from_bm
    parts.append(obj_from_bm('glassRidge', bm, glass))
    return join('skylight', parts)


def nets(steel, net):
    W, L, H = 6.4, 22.0, 3.2
    parts = []
    for i in range(6):
        z = -L / 2 + i * L / 5
        for x in (-W / 2, 0.0, W / 2):
            parts.append(cyl(f'post{i}{x}', 0.04, 0.04, H, (x, z, H / 2), steel, seg=6))
    for x in (-W / 2, 0.0, W / 2):
        parts.append(box(f'rail{x}', (0.05, L, 0.05), (x, 0, H), steel))
    nets_ = [box(f'side{x}', (0.02, L, H), (x, 0, H / 2), net) for x in (-W / 2, 0.0, W / 2)]
    nets_.append(box('roof', (W, L, 0.02), (0, 0, H), net))
    nets_.append(box('back', (W, 0.02, H), (0, L / 2, H / 2), net))
    return join('nets', parts + nets_)


def build():
    reset()
    beige = mat('beige', (0.86, 0.79, 0.66), 0.85)
    steel = mat('steel', (0.30, 0.32, 0.34), 0.4, 0.7)
    deck = mat('deck', (0.62, 0.60, 0.56), 0.9)
    frame = mat('frame', (0.90, 0.87, 0.80), 0.8)
    glass = mat('glass', (0.36, 0.47, 0.52), 0.15, 0.3)
    slab = mat('slab', (0.70, 0.68, 0.64), 0.9)
    fin(beige)
    cafe(steel, deck).location = (0, 0, 0)
    bridge(frame, glass, slab)
    white = mat('white', (0.93, 0.92, 0.89), 0.85)
    granite = mat('granite', (0.55, 0.55, 0.54), 0.6)
    gate(white, granite)
    skylight(frame, glass)
    net = mat('net', (0.10, 0.11, 0.10), 0.9)
    bsdf = net.node_tree.nodes.get('Principled BSDF')
    if bsdf: bsdf.inputs['Alpha'].default_value = 0.35
    if hasattr(net, 'surface_render_method'): net.surface_render_method = 'BLENDED'
    else: net.blend_method = 'BLEND'
    nets(steel, net)
    export('ringroad.glb')


if __name__ == '__main__':
    build()
    from props import OUT
    print('ringroad.glb', os.path.getsize(os.path.join(OUT, 'ringroad.glb')), 'bytes')
