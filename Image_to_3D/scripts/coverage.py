import sys, os, json, subprocess, numpy as np
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
run = sys.argv[1].rstrip("/"); model = sys.argv[2] if len(sys.argv) > 2 else "0"
out = f"{run}/check_m{model}"; txt = f"{out}/txt"; os.makedirs(txt, exist_ok=True)
subprocess.run(["colmap", "model_converter", "--input_path", f"{run}/sparse/{model}",
                "--output_path", txt, "--output_type", "TXT"], capture_output=True)

fr = json.load(open(f"{run}/ingest.json"))["frames"]
lines = [l for l in open(f"{txt}/images.txt") if not l.startswith("#")][0::2]
reg = {l.split()[9] for l in lines}
ok = np.array([f["file"] in reg for f in fr]); t = np.array([f["t_sec"] for f in fr])
print(f"model {model}: {ok.sum()} registered, {(~ok).sum()} missing of {len(fr)}")

i = 0
while i < len(ok):
    if not ok[i]:
        j = i
        while j + 1 < len(ok) and not ok[j + 1]: j += 1
        print(f"  missing {fr[i]['file']}..{fr[j]['file']}  t={t[i]:.1f}-{t[j]:.1f}s ({j-i+1} frames)")
        i = j
    i += 1

fig, ax = plt.subplots(2, 1, figsize=(14, 3.5), sharex=True)
ax[0].imshow(ok[None], aspect="auto", cmap="RdYlGn", extent=[t[0], t[-1], 0, 1])
ax[0].set_yticks([]); ax[0].set_title("registered (green) / missing (red) over video time")
ax[1].plot(t, [f["sharpness"] for f in fr], lw=0.7); ax[1].set_ylabel("sharpness")
ax[1].set_xlabel("video time (s)")
plt.tight_layout(); plt.savefig(f"{out}/coverage.png", dpi=110); print("saved", f"{out}/coverage.png")