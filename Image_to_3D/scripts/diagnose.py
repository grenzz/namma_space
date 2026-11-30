import sqlite3, json, sys, numpy as np
run = sys.argv[1]
ing = json.load(open(f"{run}/ingest.json"))
fr = {f["file"]: f for f in ing["frames"]}
print(f"video: {ing['n_frames']} frames @ {ing['fps']:.1f} fps, window={ing['window']} "
      f"-> kept frame every {ing['window']/ing['fps']:.2f}s")

db = sqlite3.connect(f"{run}/database.db")
names = dict(db.execute("select image_id, name from images"))
ids = sorted(names, key=lambda i: names[i])
kp = dict(db.execute("select image_id, rows from keypoints"))
M = 2147483647
raw = {divmod(p, M): r for p, r in db.execute("select pair_id, rows from matches")}
inl = {divmod(p, M): r for p, r in db.execute("select pair_id, rows from two_view_geometries")}

groups = {"zero": [], "weak(1-29)": [], "good(30+)": []}
for a, b in zip(ids, ids[1:]):
    n = inl.get((a, b), 0) or 0
    g = "zero" if n == 0 else "weak(1-29)" if n < 30 else "good(30+)"
    fa, fb = fr[names[a]], fr[names[b]]
    groups[g].append(dict(
        raw=raw.get((a, b), 0) or 0,
        gap=fb["src_frame"] - fa["src_frame"],
        sharp=min(fa["sharpness"], fb["sharpness"]),
        kp=min(kp.get(a, 0), kp.get(b, 0)),
    ))

print(f"{'group':12s} {'count':>5s} {'raw_matches':>11s} {'src_gap':>8s} {'min_sharp':>10s} {'min_kp':>7s}   (medians)")
for g, rows in groups.items():
    if not rows: continue
    m = lambda k: np.median([r[k] for r in rows])
    print(f"{g:12s} {len(rows):5d} {m('raw'):11.0f} {m('gap'):8.0f} {m('sharp'):10.1f} {m('kp'):7.0f}")