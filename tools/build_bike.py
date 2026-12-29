#!/usr/bin/env python3
"""Build the game's motorcycle from the detailed NX500, and seat the old model's rider on it.

nx500.glb is made of ~1,470 clean separate parts, so every part can be kept whole and given its own colour
(checked against video of a real NX500: graphite engine, frame and swingarm, bright silencer and discs).
The luggage, flagpole and side stand are left off. The rider comes from the earlier rider25.glb (in git at c9a9168).
Usage: build_bike.py <nx500.glb> <old rider25.glb> <out.glb>     needs numpy, scipy, fast-simplification"""
import json, struct, sys
import numpy as np, fast_simplification
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

def load(f):
    b = open(f, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); B = b[28 + n:]; out = {}
    at = {x.get('mesh'): x.get('translation') or [0, 0, 0] for x in j['nodes']}
    def rd(ai, w):
        a = j['accessors'][ai]; v = j['bufferViews'][a['bufferView']]; dt = {5126: np.float32, 5125: np.uint32, 5123: np.uint16}[a['componentType']]
        return np.frombuffer(B, dt, a['count'] * w, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, w)
    for i, m in enumerate(j['meshes']):
        p = m['primitives'][0]; out[m['name']] = (rd(p['attributes']['POSITION'], 3).astype(float) + at[i], rd(p['indices'], 1).reshape(-1, 3).astype(int))
    return out
def merge(P):
    V, F, o = [], [], 0
    for v, f in P: V.append(v); F.append(f + o); o += len(v)
    return np.concatenate(V), np.concatenate(F)
def weld(V, F, tol=1e-4):
    _, first, inv = np.unique(np.round(V / tol).astype(np.int64), axis=0, return_index=True, return_inverse=True); T = inv.ravel()[F]
    return V[first], T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 2] != T[:, 0])]
def numbered(V, F):                                                          # same numbering every run: the lists below rely on it
    _, inv = np.unique(np.round(V / 1e-4).astype(np.int64), axis=0, return_inverse=True); return parts(inv.max() + 1, inv.ravel()[F], F)
def parts(n, F, G=None):
    G = F if G is None else G; e = np.concatenate([F[:, :2], F[:, 1:]]); _, l = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(n, n)), directed=False)
    c = l[F[:, 0]]; o = np.argsort(c, kind='stable'); return [G[g] for g in np.split(o, np.flatnonzero(np.diff(c[o])) + 1)]

# ---------- the motorcycle ----------
V, F = merge(load(sys.argv[1]).values()); PARTS = numbered(V, F)               # number the parts before anything moves
# the front tyre and rim were modelled 2 cm off the axle that the discs and fork share: put them on it, and lift the mudguard clear
for i, d in ((1139, (.0048, .0213)), (1219, (.0047, .0213)), (1151, (0, .016)), (1154, (0, .016))): V[np.unique(PARTS[i]), :2] += d
V[:, 2] += 0.017                                                             # centre the wheels on the track
def tube(a, b, r, n=20):                                                      # a closed cylinder from a to b, added as one more part
    global V
    a, b = np.array(a), np.array(b); d = (b - a) / np.linalg.norm(b - a); e = np.array([d[1], -d[0], 0]); w = np.linspace(0, 2 * np.pi, n, endpoint=False)[:, None]; ring = r * (np.cos(w) * e + np.sin(w) * np.array([0, 0, 1])); k = len(V); q = np.arange(n); m = (q + 1) % n
    V = np.concatenate([V, a + ring, b + ring, [a, b]]); PARTS.append(np.concatenate([np.c_[k + q, k + n + q, k + m], np.c_[k + m, k + n + q, k + n + m], np.c_[k + q, k + m, np.full(n, k + 2 * n)], np.c_[k + n + m, k + n + q, np.full(n, k + 2 * n + 1)]]))
# the model has the fork clamps and the lower castings but not the legs between them: both clamps and the castings lie on this line
fork = lambda y, z: (.513 - (y - .770) * .4795, y, z)
N = len(PARTS); LEGS, STANCHIONS = {N, N + 1}, {N + 2, N + 3}
for z in (.0965, -.0895): tube(fork(.668, z), fork(1.0, z), .0275)            # outer tube: moves with the frame
for z in (.0965, -.0895): tube(fork(.47, z), fork(.86, z), .0195)             # polished inner tube: stays down with the wheel
FX, RX = 0.735, -0.675
front = V[(abs(V[:, 0] - FX) < 0.12) & (V[:, 1] < 0.2) & (abs(V[:, 2]) < 0.08), 1].min(); V[:, 1] -= front
rear = V[(abs(V[:, 0] - RX) < 0.12) & (V[:, 1] < 0.2) & (abs(V[:, 2]) < 0.08), 1].min()
t = -np.arctan2(rear, FX - RX); c, s = np.cos(-t), np.sin(-t)                # it was modelled on its stand: put both tyres down
x, y = V[:, 0] - FX, V[:, 1].copy(); V[:, 0], V[:, 1] = x * c - y * s + FX, x * s + y * c
print('levelled by %.2f deg' % np.degrees(-t), 'rear now', round(V[(abs(V[:, 0] - RX) < 0.12) & (abs(V[:, 2]) < 0.08), 1].min(), 3))

RED, GRAPHITE, DARK, STEEL, BRIGHT, GLASS, LAMP, TYRE, RIM = None, .115, .07, .42, .66, .2, .95, .062, .105
groups = {'body': [], 'chassis': [], 'axles': [], 'wheelF': [], 'wheelR': []}
P = [(f, V[f].reshape(-1, 3).min(0), V[f].reshape(-1, 3).max(0)) for f in PARTS]
def big_tyre(front): return max((p for p in P if (p[1][0] > 0.3) == front and abs(p[2][0] - p[1][0]) > 0.55 and p[1][1] < 0.06), key=lambda p: len(p[0]))
hub = {}
for k, front in (('wheelF', True), ('wheelR', False)): f, lo, hi = big_tyre(front); hub[k] = ((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (hi[1] - lo[1]) / 2); print(k, np.round(hub[k], 3))
LUGGAGE = {0, 1, 2, 3, 6, 7, 19, 20, 21, 22, 28, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 48, 49, 62, 63, 86, 145, 146}
PAINT = {52, 53, 424, 731, 732}                                              # tail, tank, upper fairing: white on the real one, red here
SILENCER = {78, 83, 89, 91, 219, 220, 228, 261, 263}                         # bright shield and end cap round a darker can
PIPES = {792, 793}
CRUMBS = {373, 385, 434, 437, 438, 472, 484, 494, 498, 500, 501, 513, 521, 1248, 1249, 1250, 1254, 1259, 1265, 1272, 1284, 1314}      # side stand springs; clips whose hose was never modelled
SPIN = {76, 79, 82, 87, 88, 97, 101, 115, 116, 121, 136, 138, 150, 151, 157, 1410, 1411, 1413, 1414, 1418, 1419, 1420, 1421, 1424, 1428, 1436, 1437, 1438, 1439, 1444, 1445, 1446, 1455, *range(1460, 1469)}      # disc and sprocket carriers and their bolts
HANGERS = {155, 177, 178, 181, 182, 183, 184, 267, 268, 337, 338}                                     # bare-metal foot rest plates
for i, (f, lo, hi) in enumerate(P):
    mid, size, zmax, n = (lo + hi) / 2, hi - lo, max(abs(lo[2]), abs(hi[2])), len(f)
    if i in LUGGAGE or i in CRUMBS or (mid[0] < -.42 and mid[1] > .62 and zmax > .225): continue
    if mid[2] < -.1 and lo[1] < .19 and -.45 < lo[0] and hi[0] < .1: continue                                         # side stand, down
    k = next((k for k, (ax, ay, r) in hub.items() if abs(mid[0] - ax) < .03 and abs(mid[1] - ay) < .03 and size[0] > .1 and abs(size[0] - size[1]) < .03), None)
    if not k: k = next((k for k, (ax, ay, r) in hub.items() if .06 < np.hypot(mid[0] - ax, mid[1] - ay) < r * .97 and size.max() < .09 and zmax < .08 and mid[1] < ay - .12), None)       # valves
    if i in SPIN: groups['wheelF' if i > 1000 else 'wheelR'].append((f, STEEL if n > 200 else .3)); continue
    if k: r = size[1] / 2; groups[k].append((f, TYRE if r > hub[k][2] * .97 else STEEL if size[2] < .02 and r < .17 else RIM)); continue
    tone = .15
    if i in PAINT: tone = RED
    elif i in SILENCER: tone = BRIGHT
    elif i in PIPES: tone = .5
    elif i in LEGS: tone = .2
    elif i in STANCHIONS: tone = .78
    elif i in HANGERS: tone = STEEL
    elif i == 1246: tone = GLASS
    elif .6 < lo[0] and lo[1] > .85 and hi[1] < 1.1 and size.max() < .16 and mid[2] ** 2 < .01: tone = LAMP
    elif zmax > .28 and lo[1] > 1.15: tone = DARK
    elif i == 61: tone = .085                                                 # saddle
    elif -.2 < mid[0] < .36 and .2 < mid[1] < .66: tone = .29 if n > 700 else .19       # engine: a shade lighter, so its shape reads
    low = (mid[0] > .45 and mid[1] < .72 and hi[1] < .97 and lo[1] < .6) or i == 64 or i in STANCHIONS or (mid[0] < -.5 and hi[1] < .54 and abs(mid[2]) < .14 and i not in SILENCER)
    groups['body' if tone is None else 'axles' if low and i not in LEGS else 'chassis'].append((f, tone))          # axles: fork legs, mudguard, brakes, swingarm: they stay down with the wheels

# parts buried so deep that no camera can see them are left out
def seen(items, cell=.004):
    pts, own = [], []; rng = np.random.default_rng(1)
    for i, (f, _) in enumerate(items):
        T = V[f]; a = np.linalg.norm(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), axis=1) / 2; n = np.maximum(1, a / (cell * .55) ** 2).astype(int); T = np.repeat(T, n, 0)
        u, v = rng.random((2, len(T), 1)); m = u + v > 1; u, v = np.where(m, 1 - u, u), np.where(m, 1 - v, v); pts.append(T[:, 0] + u * (T[:, 1] - T[:, 0]) + v * (T[:, 2] - T[:, 0])); own.append(np.full(len(T), i))
    pts, own = np.concatenate(pts), np.concatenate(own); hits = np.zeros(len(items), int)
    for az in range(0, 360, 20):
        for el in (-12, 8, 30, 60):
            a, e = np.radians(az), np.radians(el); d = np.array([np.cos(e) * np.cos(a), np.sin(e), np.cos(e) * np.sin(a)]); r = np.cross([0, 1, 0], d); r /= np.linalg.norm(r); up = np.cross(d, r)
            k = np.floor(pts @ r / cell).astype(int) * 4096 + np.floor(pts @ up / cell).astype(int); z = pts @ d; o = np.lexsort((-z, k)); first = np.r_[True, np.diff(k[o]) != 0]; top = z[o][first][np.cumsum(first) - 1]
            vis = own[o][z[o] > top - .002]; hits = np.maximum(hits, np.bincount(vis, minlength=len(items)))
    return hits
allp = [(k, it) for k in groups for it in groups[k]]; h = seen([it for _, it in allp]); hidden = {id(it) for (k, it), n in zip(allp, h) if n < 30 and it[1] not in (.2, .78) and k in ('chassis', 'axles')}
print(len(hidden), 'hidden parts dropped,', sum(len(it[0]) for _, it in allp if id(it) in hidden), 'triangles')
for k in ('chassis', 'axles'): groups[k] = [it for it in groups[k] if id(it) not in hidden]

# ---------- the rider ----------
old = load(sys.argv[2]); rv, rf = weld(*old['rider'])
rp = parts(len(rv), rf); big = max(rp, key=len); keep = [big]
for f in rp:
    q = rv[f].reshape(-1, 3); lo, hi = q.min(0), q.max(0); m = (lo + hi) / 2
    if f is not big and len(f) > 400: keep.append(f)                          # the small ones are bits of peg, lever, engine and exhaust
rf = np.concatenate(keep); c = rv[rf].mean(1)
rf = rf[~(((c[:, 0] > .02) & (c[:, 1] < .62)) | ((c[:, 0] < -.37) & (c[:, 1] < .5)) | (c[:, 1] < .293) | ((c[:, 0] < -.29) & (c[:, 1] < .74)) | ((c[:, 0] < -.33) & (c[:, 1] < .84)) | ((c[:, 0] > .2) & (c[:, 1] > 1.13) & (c[:, 1] < 1.31)))]
def ss(v, a, b): q = np.clip((v - a) / (b - a), 0, 1); return q * q * (3 - 2 * q)
hand = 1 - ss(np.hypot(rv[:, 0] - .24, rv[:, 1] - 1.06), .09, .42); hand *= rv[:, 1] > .8
foot = 1 - ss(rv[:, 1], .42, .95)
bars, pegs = V[(abs(V[:, 2]) > .33) & (abs(V[:, 1] - 1.12) < .05) & (V[:, 0] > 0)].mean(0), V[(abs(V[:, 2]) > .2) & (abs(V[:, 0] + .23) < .03) & (V[:, 1] > .25) & (V[:, 1] < .36)]
print('bars', np.round(bars, 3), 'peg top', round(pegs[:, 1].max(), 3))
rv[:, 0] += hand * (bars[0] + .035 - .24); rv[:, 1] += hand * (bars[1] - 1.055) + foot * (pegs[:, 1].max() - .293)

c = rv[rf].mean(1); az = abs(c[:, 2])                                         # the old bike's bar ends, brake reservoir and levers, still in his hands
rf = rf[~((c[:, 1] < 1.2) & (c[:, 1] > .95) & ((c[:, 0] > .252) | ((az > .397) & (c[:, 0] > .122)) | ((az > .412) & (c[:, 0] > .09)) | ((c[:, 0] > .2) & (c[:, 1] < 1.055)) | ((az < .235) & (c[:, 0] > .2))))]
rp = parts(len(rv), rf); rf = np.concatenate([f for f in rp if len(f) > 200])

# ---------- thin out, and write ----------
def thin(v, f, keep):                                                        # part by part, so nothing merges or tears
    v2, f2 = weld(v[f].reshape(-1, 3), np.arange(len(f) * 3).reshape(-1, 3), 1e-5)
    if len(f2) < 40 or keep >= 1: return v2, f2
    a, b = fast_simplification.simplify(v2.astype(np.float32), f2.astype(np.int32), target_reduction=float(min(.96, 1 - keep)), agg=4); return a.astype(float), b
out, views, acc, meshes, nodes = b'', [], [], [], []
def put(data, target, extra):
    global out
    raw = data.tobytes(); out += b'\0' * (-len(out) % 4); views.append(dict(buffer=0, byteOffset=len(out), byteLength=len(raw), target=target)); out += raw; acc.append(dict(extra, bufferView=len(views) - 1)); return len(acc) - 1
BUDGET = {'body': 13000, 'chassis': 45000, 'axles': 15000, 'wheelF': 8500, 'wheelR': 9500}
def write(name, items, origin=(0, 0, 0)):
    vs, fs, cs, o = [], [], [], 0
    for v, f, tone in items: vs.append(v - origin); fs.append(f + o); cs.append(np.full(len(v), 0 if tone is None else tone)); o += len(v)
    v, f, col = np.concatenate(vs).astype(np.float32), np.concatenate(fs).astype(np.uint32), np.concatenate(cs)
    at = {'POSITION': put(v, 34962, dict(componentType=5126, count=len(v), type='VEC3', min=v.min(0).tolist(), max=v.max(0).tolist()))}
    if name not in ('body', 'rider'):
        rgb = np.stack([col, col * 1.01, col * 1.04, np.ones(len(col))], 1).clip(0, 1); at['COLOR_0'] = put((rgb * 255).round().astype(np.uint8), 34962, dict(componentType=5121, normalized=True, count=len(v), type='VEC4'))
    meshes.append(dict(name=name, primitives=[dict(attributes=at, indices=put(f.ravel(), 34963, dict(componentType=5125, count=f.size, type='SCALAR')))])); nodes.append(dict(name=name, mesh=len(meshes) - 1, translation=list(map(float, origin)))); print(name, len(f), 'triangles')
for name, items in groups.items():
    total = sum(len(f) for f, _ in items); items = [(f, tn) for f, tn in items if np.ptp(V[f].reshape(-1, 3), 0).max() > .012]
    k = lambda n, tn: min(1, max(.1, BUDGET[name] / total * (99 if tn in (.2, .78) or (name in hub and tn == STEEL) else 2 if tn == TYRE else 9 if tn in (.5, BRIGHT) or 900 < n < 940 else 1.6 if n < 1000 else 1 if n < 3000 else .7)))
    done = [(*thin(V, f, k(len(f), tn)), tn) for f, tn in items]; at = (*hub[name][:2], 0) if name in hub else (0, 0, 0)
    if name in hub:                                                          # spokes and discs apart from the hoop, so they can blur at speed
        edge, r0, r1 = {'wheelF': (.247, .234, .258), 'wheelR': (.209, .196, .219)}[name]; inner = []
        for q, (v, f, tn) in enumerate(done): r = np.hypot(*(v[f].mean(1) - at)[:, :2].T); out_ = (r > edge) | ((r < .042) & (tn != STEEL)); inner.append((v, f[~out_], tn)); done[q] = (v, f[out_], tn)
        rim = np.concatenate([v[f].reshape(-1, 3) - at for v, f, tn in done if tn == RIM]); q = np.hypot(rim[:, 0], rim[:, 1]); z = rim[(q > r0) & (q < r1), 2]; z0, z1 = z.min() - .001, z.max() + .001; m = 48     # a true round band where they were parted
        a = np.linspace(0, 2 * np.pi, m, endpoint=False); prof = [(r0, z0), (r0, z1), (r1, z1), (r1, z0)]; bv = np.array([[r * np.cos(b), r * np.sin(b), h] for r, h in prof for b in a]) + at; bf = []
        for e in range(4):
            for b in range(m): i0, i1, j0, j1 = e * m + b, e * m + (b + 1) % m, (e + 1) % 4 * m + b, (e + 1) % 4 * m + (b + 1) % m; bf += [(i0, j0, i1), (i1, j0, j1)]
        bf = np.array(bf); T = bv[bf]; nrm = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); c_ = T.mean(1) - at; rad = np.hypot(c_[:, 0], c_[:, 1])[:, None]; out3 = np.c_[c_[:, :2] / rad * np.sign(rad - (r0 + r1) / 2) * (abs(rad - (r0 + r1) / 2) > .4 * (r1 - r0)), np.sign(c_[:, 2] - (z0 + z1) / 2) * (abs(rad[:, 0] - (r0 + r1) / 2) < .4 * (r1 - r0))]
        flip = (nrm * out3).sum(1) < 0; bf[flip] = bf[flip][:, ::-1]; done.append((bv, bf, RIM)); print('band', name, np.round([z0, z1], 3), 'flipped', int(flip.sum()))
        write('spin' + name[-1], [p for p in inner if len(p[1])], at); done = [p for p in done if len(p[1])]
    write(name, done, at)
write('rider', [(*thin(rv, rf, .8), None)])
nodes.append(dict(name='world', children=list(range(len(nodes)))))
j = dict(asset=dict(version='2.0', generator='build_bike.py'), scene=0, scenes=[dict(nodes=[len(nodes) - 1])], nodes=nodes, meshes=meshes, accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(out))])
out += b'\0' * (-len(out) % 4); js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
open(sys.argv[3], 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(out)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(out), 0x004E4942) + out)
