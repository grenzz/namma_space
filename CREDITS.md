# Open-source credits

Namma Space is built on the following open-source projects, used under their own licences. No code from them has been relicensed.

## Reconstruction
| Project | Use | Licence |
|---|---|---|
| [COLMAP](https://github.com/colmap/colmap) | Structure-from-motion, camera poses | BSD-3-Clause |
| [3D Gaussian Splatting](https://github.com/graphdeco-inria/gaussian-splatting) (Inria / GraphDeco) | The method, and the image conversion script | Inria non-commercial research licence for the original code |
| [OpenSplat](https://github.com/pierotofy/OpenSplat) | Gaussian splat training | AGPL-3.0 |
| [PlayCanvas splat-transform](https://github.com/playcanvas/splat-transform) | Compressed PLY export | MIT |
| OpenCV, NumPy, plyfile, PyTorch | Frame extraction and scripts | Apache-2.0 / BSD / MIT |

## Web viewer
| Project | Use | Licence |
|---|---|---|
| [Spark](https://github.com/sparkjsdev/spark) | Gaussian splat rendering | MIT |
| [Three.js](https://threejs.org) | 3D engine | MIT |
| React, React Router | UI | MIT |
| Vite, Tailwind CSS, Zustand, Framer Motion | Build, styling, state, animation | MIT |
| Lucide, Hugeicons, Geist (Vercel) | Icons and font | ISC / MIT / OFL |
| Bun, Git LFS, GitHub Pages and Actions | Tooling and hosting | MIT / MIT / n/a |

No paid or restricted API is used anywhere in the capture, reconstruction or viewer. The viewer has no backend and the repository contains no API keys.
