import os, sys, json, subprocess, sqlite3
import numpy as np, cv2
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt

RUN = sys.argv[1]
MODEL = sys.argv[2] if len(sys.argv) > 2 else "0"
CK = f"{RUN}/check_m{MODEL}"; os.makedirs(CK, exist_ok=True)
txt = f"/tmp/txt_{os.path.basename(RUN)}_{MODEL}"; os.makedirs(txt, exist_ok=True)
subprocess.run(["colmap", "model_converter", "--input_path", f"{RUN}/sparse/{MODEL}",
                "--output_path", txt, "--output_type", "TXT"], capture_output=True)

cent = {}
for l in [l for l in open(f"{txt}/images.txt") if not l.startswith("#")][0::2]:
    p = l.split()
    qw, qx, qy, qz = map(float, p[1:5]); t = np.array(list(map(float, p[5:8])))
    R = np.array([[1-2*(qy*qy+qz*qz), 2*(qx*qy-qz*qw), 2*(qx*qz+qy*qw)],
                  [2*(qx*qy+qz*qw), 1-2*(qx*qx+qz*qz), 2*(qy*qz-qx*qw)],
                  [2*(qx*qz-qy*qw), 2*(qy*qz+qx*qw), 1-2*(qx*qx+qy*qy)]])
    cent[p[9]] = -R.T @ t

num = lambda n: int(n.split("_")[1].split(".")[0])
reg = sorted(cent, key=num); idx = np.array([num(n) for n in reg])
C = np.array([cent[n] for n in reg])

db = sqlite3.connect(f"{RUN}/database.db")
name2id = {n: i for i, n in db.execute("select image_id, name from images")}
M = 2147483647
def inl(a, b):
    i, j = sorted((name2id[a], name2id[b]))
    r = db.execute("select rows from two_view_geometries where pair_id=?", (i*M + j,)).fetchone()
    return r[0] if r else 0

steps = [(reg[i], reg[i+1], float(np.linalg.norm(C[i+1]-C[i])))
         for i in range(len(reg)-1) if idx[i+1]-idx[i] == 1]
med = np.median([s for _, _, s in steps])
jumps = sorted([(s/med, a, b) for a, b, s in steps if s > 8*med], reverse=True)
print(f"{RUN} model {MODEL}: {len(reg)} frames, median step {med:.4f}, jumps >8x: {len(jumps)}")
for r, a, b in jumps:
    print(f"  {a} -> {b}  {r:6.1f}x  consecutive-pair inliers={inl(a, b)}")

def tile(a, b, label, h=300):
    ims = []
    for n in (a, b):
        im = cv2.imread(f"{RUN}/images/{n}"); s = h / im.shape[0]
        ims.append(cv2.resize(im, (int(im.shape[1]*s), h)))
    t = np.hstack(ims)
    bar = np.full((28, t.shape[1], 3), 255, np.uint8)
    cv2.putText(bar, label, (4, 20), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 1)
    return np.vstack([bar, t])

def sheet(tiles, path, cols=3):
    if not tiles: return
    w = max(t.shape[1] for t in tiles); hh = max(t.shape[0] for t in tiles)
    pad = [cv2.copyMakeBorder(t, 0, hh-t.shape[0], 0, w-t.shape[1], cv2.BORDER_CONSTANT,
                              value=(255, 255, 255)) for t in tiles]
    while len(pad) % cols: pad.append(np.full_like(pad[0], 255))
    cv2.imwrite(path, np.vstack([np.hstack(pad[i:i+cols]) for i in range(0, len(pad), cols)]))

sheet([tile(a, b, f"JUMP {r:.0f}x inl={inl(a, b)}") for r, a, b in jumps[:9]], f"{CK}/jumps.jpg")

regset = set(reg)
far = sorted(((r, a, b) for a, b, r in
              ((id2n[p // M], id2n[p % M], r) for id2n in [{v: k for k, v in name2id.items()}]
               for p, r in db.execute("select pair_id, rows from two_view_geometries where rows >= 50"))
              if a in regset and b in regset and abs(num(a) - num(b)) > 60), reverse=True)
print(f"long-range verified pairs inside this model: {len(far)}")
def pick(cands, k):
    out, used = [], []
    for r, a, b in cands:
        if all(abs(num(a)-u) > 15 and abs(num(b)-u) > 15 for u in used):
            out.append((r, a, b)); used += [num(a), num(b)]
        if len(out) == k: break
    return out
strong = pick(far, 6)
weak = pick([x for x in far if x[0] < 120], 6)
sheet([tile(a, b, f"LONG-RANGE STRONG inl={r}") for r, a, b in strong], f"{CK}/far_strong.jpg")
sheet([tile(a, b, f"LONG-RANGE WEAK inl={r}") for r, a, b in weak], f"{CK}/far_weak.jpg")

xy = (C - C.mean(0)) @ np.linalg.svd(C - C.mean(0), full_matrices=False)[2][:2].T
plt.figure(figsize=(9, 5)); plt.plot(xy[:, 0], xy[:, 1], "-", color="lightgray", lw=0.5)
sc = plt.scatter(xy[:, 0], xy[:, 1], c=idx, s=6, cmap="viridis"); plt.colorbar(sc)
jn = {a for _, a, _ in jumps}
jx = [(xy[reg.index(n)]) for n in jn]
if jx: plt.scatter(*np.array(jx).T, c="red", marker="x", s=40)
plt.axis("equal"); plt.title(f"{os.path.basename(RUN)} model {MODEL} (red x = jump)")
plt.savefig(f"{CK}/trajectory.png", dpi=110)
print("saved to", CK)