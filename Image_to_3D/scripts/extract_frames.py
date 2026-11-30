import argparse, json, os, time
import cv2

ap = argparse.ArgumentParser()
ap.add_argument("video")
ap.add_argument("out")                      # e.g. data/lhc_corridor/runs/r001/images
ap.add_argument("--target", type=int, default=700)
ap.add_argument("--maxside", type=int, default=1600)     # long side of saved images
ap.add_argument("--score_side", type=int, default=1280)  # long side used for blur scoring
a = ap.parse_args()

os.makedirs(a.out, exist_ok=True)
cap = cv2.VideoCapture(a.video)
n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
fps = cap.get(cv2.CAP_PROP_FPS)
win = max(1, n // a.target)

best, best_s, best_i = None, -1.0, 0
idx, saved, log = 0, 0, []
t0 = time.time()
while True:
    ok, f = cap.read()
    if not ok:
        break
    g = cv2.cvtColor(f, cv2.COLOR_BGR2GRAY)
    k = a.score_side / max(g.shape)
    if k < 1:
        g = cv2.resize(g, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    s = float(cv2.Laplacian(g, cv2.CV_32F).var())
    if s > best_s:
        best, best_s, best_i = f, s, idx
    idx += 1
    if idx % win == 0:
        h, w = best.shape[:2]
        k = a.maxside / max(h, w)
        if k < 1:
            best = cv2.resize(best, (int(w * k), int(h * k)), interpolation=cv2.INTER_AREA)
        name = f"img_{saved:04d}.jpg"
        cv2.imwrite(os.path.join(a.out, name), best, [cv2.IMWRITE_JPEG_QUALITY, 95])
        log.append({"file": name, "src_frame": best_i,
                    "t_sec": round(best_i / fps, 3), "sharpness": round(best_s, 2)})
        saved += 1
        best, best_s = None, -1.0

report = {"video": a.video, "n_frames": n, "fps": fps, "window": win,
          "n_saved": saved, "saved_size_hw": list(best.shape[:2]) if best is not None else None,
          "frames": log}
parent = os.path.dirname(os.path.abspath(a.out))
json.dump(report, open(os.path.join(parent, "ingest.json"), "w"), indent=1)

img0 = cv2.imread(os.path.join(a.out, "img_0000.jpg"))
print(f"saved {saved} images in {time.time()-t0:.0f}s, first image (h,w) = {img0.shape[:2]}")