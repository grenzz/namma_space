# Sample test data

`frames/` holds 10 frames (every 30th image) from our R&D building capture, already extracted at 1600 px. They show what `Image_to_3D/frame.py` produces from a walkthrough video.

Quick check without a GPU:

```bash
pip install -r Image_to_3D/requirements.txt
python Image_to_3D/frame.py <your_video.mp4> ./frames_out 300
```

The viewer itself needs no data to try: two finished venues ship with the repo under `public/venues/` (`rnd_iiitd` and `auditorium`). Run `bun install && bun run dev` and open `/#/rnd_iiitd` or `/#/auditorium`.
