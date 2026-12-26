#!/usr/bin/env python3
"""Reassign triangles that the bike/rider split put on the wrong side.

The heuristic split (split_hero.py) cut the rider flat at hip height and knee-down, leaving his
seat and boots on the bike, and gave him a few pieces of fairing. Moving those back lets the
rider lift off the seat without leaving anything behind.
Usage: fix_rider_parts.py <in.glb> <out.glb>   (run once, on the original split)"""
import json, struct, sys
import numpy as np

b = open(sys.argv[1], 'rb').read()
n = struct.unpack('<I', b[12:16])[0]
j, B = json.loads(b[20:20 + n]), b[28 + n:]

def read(ai, dtype, w):
    a = j['accessors'][ai]; v = j['bufferViews'][a['bufferView']]
    return np.frombuffer(B, dtype, a['count'] * w, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, w)

parts = {}
for m in j['meshes']:
    p = m['primitives'][0]; ia = j['accessors'][p['indices']]
    parts[m['name']] = (read(p['attributes']['POSITION'], np.float32, 3), read(p['indices'], {5125: np.uint32, 5123: np.uint16}[ia['componentType']], 1).reshape(-1, 3).astype(np.int64))

def components(P, F):
    _, inv = np.unique(np.round(P / 1e-4).astype(int), axis=0, return_inverse=True); inv = inv.ravel()
    par = list(range(inv.max() + 1))
    def f(a):
        while par[a] != a: par[a] = par[par[a]]; a = par[a]
        return a
    for t in inv[F]:
        x, y, z = map(f, t); par[y] = x; par[f(z)] = x
    return np.array([f(v) for v in inv[F[:, 0]]])

bp, bf = parts['body']; rp, rf = parts['rider']
c = bp[bf].mean(1); comp = components(bp, bf)
to_rider = np.zeros(len(bf), bool)
for k in np.unique(comp):                                   # his seat: loose pieces floating above the saddle
    s = c[comp == k]; lo, hi = s.min(0), s.max(0)
    if lo[0] > -0.45 and hi[0] < -0.03 and lo[1] > 0.80 and hi[1] < 1.03: to_rider |= comp == k
print('seat faces', to_rider.sum())
boots = (np.abs(c[:, 2]) > 0.19) & (c[:, 0] > -0.36) & (c[:, 0] < -0.02) & (c[:, 1] > 0.27) & (c[:, 1] < 0.425)
to_rider |= boots; print('boot faces', boots.sum())
rc = rp[rf].mean(1)
to_body = ((rc[:, 0] > 0.1) & (rc[:, 1] < 0.98)) | ((rc[:, 0] < -0.4) & (rc[:, 1] < 0.75))
print('fairing faces', to_body.sum())

def build(*groups):                                         # merge face groups into one indexed mesh
    V = np.concatenate([P[F].reshape(-1, 3) for P, F in groups])
    u, inv = np.unique(V, axis=0, return_inverse=True)
    return u.astype(np.float32), inv.reshape(-1, 3)
parts['body'] = build((bp, bf[~to_rider]), (rp, rf[to_body]))
parts['rider'] = build((rp, rf[~to_body]), (bp, bf[to_rider]))

out, views, acc = b'', [], []
for m in j['meshes']:
    P, F = parts[m['name']]; p = m['primitives'][0]
    for data, target, a in ((P, 34962, dict(componentType=5126, count=len(P), type='VEC3', min=P.min(0).tolist(), max=P.max(0).tolist())), (F.astype(np.uint16 if len(P) < 65536 else np.uint32).ravel(), 34963, dict(componentType=5123 if len(P) < 65536 else 5125, count=F.size, type='SCALAR'))):
        raw = data.tobytes(); out += b'\0' * (-len(out) % 4); views.append(dict(buffer=0, byteOffset=len(out), byteLength=len(raw), target=target)); out += raw
        acc.append(dict(a, bufferView=len(views) - 1))
    p['attributes'] = {'POSITION': len(acc) - 2}; p['indices'] = len(acc) - 1
j.update(accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(out))])
js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
open(sys.argv[2], 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(out)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(out), 0x004E4942) + out)
