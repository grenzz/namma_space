import re, subprocess, sys, os, sqlite3
import numpy as np

run = sys.argv[1]
db = sqlite3.connect(f"{run}/database.db")
kp = np.array([r for (r,) in db.execute("select rows from keypoints")])
n_img = db.execute("select count(*) from images").fetchone()[0]
print(f"{run}: {n_img} images | keypoints min/median/max: {kp.min()}/{int(np.median(kp))}/{kp.max()}")

sp = f"{run}/sparse"
models = sorted(os.listdir(sp)) if os.path.isdir(sp) else []
print(f"models: {len(models)}")
tot = 0
for m in models:
    out = subprocess.run(["colmap", "model_analyzer", "--path", f"{sp}/{m}"],
                         capture_output=True, text=True)
    txt = out.stdout + out.stderr
    g = lambda pat: (re.search(pat, txt).group(1) if re.search(pat, txt) else "?")
    reg = int(g(r"Registered images: (\d+)"))
    tot += reg
    print(f"  model {m}: {reg:4d} images | {g(r'Points: (\d+)'):>6} pts | "
          f"track {float(g(r'Mean track length: ([\d.]+)')):.1f} | "
          f"reproj {float(g(r'Mean reprojection error: ([\d.]+)')):.2f}px")
print(f"total registered: {tot} of {n_img}")
