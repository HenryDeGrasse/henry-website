# Drawing Meridian Hill

[Meridian Hill](meridian.blood) is one miniature city written in [Blood](https://github.com/anomalyco/blood). The central compass, staircases, bridges and water connect the three buildings. They share one projection, a common light pass and a clock. The buildings and their props live in [src/rooms](src/rooms), with motion in the corresponding `src/folk_*.blood` files.

- In the **Library of Two Lights**, a leaf lifts from a book. Follow two traveling lights out to a pair of writing desks.
- In the **Observatory**, the sun and moon turn around a clock face. Five meshed gears run below it.
- In the **Water Garden**, a 3–1 roll sends two checkers to the five point. The playable version has its own [board and rules](../../public/play/).
- In the **piazza**, a couple dances on the compass rose. Look for the birds above the square when the view pulls back at dusk.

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

For a single set of moving figures append `--cast garden`, `--cast library`, `--cast observatory` or `--cast piazza` to the render command. The renderer reuses only files matching [pinned.json](pinned.json). It downloads missing visual sources from the pinned revision, checks their SHA-256 digests and compiles them in a temporary directory with the local scene files. Blood resolves its image dependency from the pinned package lock. Versions of image codecs, compiler and operating system can affect the exact output.

Run a complete render before release. Changes to one building can affect occlusion, shadows, the pen pass and the still image. Copy the reviewed exports into `public/assets/art/`, rebuild the website, run [the checks](../../README.md#verify) and inspect the overview, each destination and dusk. Commit source and web exports together.

The small homepage print is a separate responsive rendition of the still. To regenerate it after a city update, run `cwebp -quiet -metadata none -resize 360 234 -q 86 -m 6 public/assets/art/city-still.webp -o public/assets/hill.webp`. The clock and lamps in `src/home.html` are registered to that 360 × 234 view.

## How the drawings reach the browser

[vista.blood](vista.blood) produces the day and dusk views. [folio.blood](folio.blood) exports the moving figures at 90 dots per metre with reference depths from the whole town. [pack.py](pack.py) draws each pose and shadow with the native library, crops transparent borders and shares repeated drawings. The clock hands and gears turn continuously around their own pivots. Keep the pivot table in `wheels()` and shadow exclusions in `folio.blood` aligned with their actors when editing the clock.

[town.py](town.py) trims blank paper to a 5,400 × 3,510 sheet at 60 dots per metre. It exports three levels of detail, three overlapping strips for close inspection, the darker print, the lamp positions and outlines, four pairs of moving sheets, and a still with all figures in place. The drawing code in [ink.js](../../public/assets/ink.js) uses the same projected coordinates for the fingertip marks, pen strokes, landmarks and camera. It reveals the painted surfaces over the initial outlines and draws the figures in depth order at 12 beats per second. Only the moving canvas needs repainting while the reader is stationary.

The entrance waits for a gesture before requesting artwork. Ordinary scrolling moves the view along a curved path between destinations. Only Explore captures drag, zoom and pinch gestures. Animation pauses offscreen, behind an open book and in background tabs. Without JavaScript a small, complete first pose remains visible. With reduced motion or Save-Data enabled, that same pose holds until the reader chooses to play or explore.
