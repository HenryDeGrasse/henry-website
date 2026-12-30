# Drawing Meridian Hill

These three miniature scenes are written in [Blood](https://github.com/anomalyco/blood). Each room has its own architecture, camera, props and movements in [src/rooms](src/rooms) and a cast in the corresponding `src/folk_*.blood` file.

- In the **Library of Two Lights**, a leaf lifts from a book. Follow two traveling lights out to a pair of writing desks.
- In the **Observatory**, the sun and moon turn around a clock face. Five meshed gears run below it.
- In the **Water Garden**, a 3–1 roll sends two checkers to the five point. The playable version has its own [board and rules](../../public/play/).

The drawing tools, model components, human and animal figures, materials, lighting, hatching and washes come from Kevin Ngo’s [Gothic World](https://github.com/kevintngo/gothic-world/tree/5a6fefdb4ca99e9b732daf8bbded11381a7c02d0). The [MIT notice](../../public/assets/art/gothic-world-LICENSE.txt) travels with the drawings. The online site serves only this project’s exports and player.

## Rebuild

The checked-in files under [public/assets/art](../../public/assets/art) are the release inputs. Rebuilding them is optional and happens on a development machine. The server and browser need no Blood installation.

Tested on macOS arm64 with [Blood 0.0.26](https://github.com/anomalyco/blood/releases/tag/v0.0.26), curl, Python, Pillow 13.0.0 and NumPy 2.5.5. From the repository root run

```sh
python3 -m venv .review/ink-env
.review/ink-env/bin/python -m pip install Pillow==13.0.0 numpy==2.5.5
.review/ink-env/bin/python tools/ink/render.py --blood blood --cache .review/drawing-cache --out .review/art
diff -qr public/assets/art .review/art
```

For a single room append `--room garden`, `--room library` or `--room observatory` to the render command. The renderer reuses only files matching [pinned.json](pinned.json). It downloads missing visual sources from the pinned revision, checks their SHA-256 digests and compiles them in a temporary directory with the six local scene files. Blood resolves its image dependency from the pinned package lock. Versions of image codecs, compiler and operating system can affect the exact output.

After reviewing a change, copy just the revised room files into `public/assets/art/`, rebuild the website, run [the checks](../../README.md#verify) and inspect both the drawing and its first pose. Commit source and web exports together.

## How the drawings reach the browser

[folio.blood](folio.blood) projects the geometry at 90 dots per meter and exports the painted scene, timed pen strokes, occlusion information and a cast of actors. [pack.py](pack.py) renders each pose and shadow with the native drawing library, crops transparent borders and shares repeated drawings. It packs a small and a detailed sheet for each room. The clock hand and gears turn continuously around their own pivots. Keep the pivot table in `wheels()` and the shadow exclusions in `folio.blood` aligned with their actors when editing the clock.

[ink.js](../../public/assets/ink.js) traces the initial outlines with Canvas paths, reveals the painted surfaces and composites the moving layers in depth order. Each room has 24 batches of simplified pen contours for the first pass. The pigment layer retains the fine hatching. Motion tracks use 12 beats per second. The map and individual chapters share a clock.

The starfield never needs these assets. The detailed sheets load on inspection. Animation pauses offscreen and in background tabs. Without JavaScript a small, complete first pose remains visible. With reduced motion or Save-Data enabled, that same pose holds until the reader chooses to play or explore.
