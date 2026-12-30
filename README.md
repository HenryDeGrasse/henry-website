# Henry deGrasse · Meridian Hill

A static portfolio for ML research and software engineering. The hand study becomes a galaxy and settles into the heading. Hold Space to keep it spinning, or use a tap, the Work link, a swipe or Escape. Reduced motion goes straight to the work. Without JavaScript the page keeps the illustration, project notes, research and links.

[Website](https://henrydegrasse.xyz/) · [Research](https://henrydegrasse.xyz/research/) · [Play Backgammon](https://henrydegrasse.xyz/play/)

## Explore Meridian Hill

Use the [work map](https://henrydegrasse.xyz/#work) or the numbered links to reach the same sections. A direct link to a section, figure or game skips the opening. A repeat visit in the same tab starts at the map. The footer returns to the opening.

Select a drawing or **Explore** to see the miniature up close. Click, pinch or use + and − to zoom. Drag or use the arrow keys to move. Press 0 to fit and Escape to go back. The pause button stops every room. **Draw again** replays the pen strokes. The numbers and text links still go directly to the work.

- In the Library, check a saved transaction. The research index leads to HTML studies, individual figures and PDFs. A figure has its own anchor, a full-size original, and an optional zoom viewer. Use the arrows to pan, + and − to zoom, 0 to fit, and Escape to close.
- In the Observatory, swap the order of two branching rules and compare the results.
- In the Garden, [try one opening turn](https://henrydegrasse.xyz/play/#opening) or [play a full game](https://henrydegrasse.xyz/play/). The rule-based opponent runs in the browser. Change the camera, select a checker and destination, drag, or use the legal-move controls. An unfinished game can resume in the current tab.

## Run locally

Python 3.11 or newer is enough to build. Only serve the rendered directory.

```sh
python3 build.py
python3 verify.py
python3 -m http.server 8787 --bind 127.0.0.1 --directory dist
```

Open [the local site](http://127.0.0.1:8787/). The project uses root-relative URLs. Loading the HTML through a file URL will skip the assets. The opener has no dependencies on the paper files or the game.

## Ship an update

This branch, `portfolio`, is the release source. Changes to the original website on `master` have no effect here. The server checks the public branch every five minutes, rebuilds static assets from one commit and switches the site after validation. The server has its own trusted copy of the renderer and verifier. Changing those Python files or the illustration generator requires a separate runtime update.

1. Edit the templates, CSS, JS or manifest. Keep only material already cleared for public distribution in Git.
2. Run the build and checks, then inspect the result. For a study, add a directory under `public/research/<id>/` with its final PDF and PNG figures. List each file under a `public` paper in `manifest.json`. A study can have just figures. For the standalone browser game, update `public/play/` and the explicit game file list.
3. Commit and push to `portfolio`. The page, game, studies and linked files change together. A failed download or invalid release leaves the last complete version in place.

The manifest controls serving, never access to GitHub itself. Removing a file from the manifest cannot make a public commit private. Never upload working drafts, credentials, user records or raw traces. Put holdbacks elsewhere.

## Add a study

Keep one stable lower-case ID per study. Use the existing entry in `manifest.json` as the schema for `kind`, `title`, `summary`, `body`, optional GitHub `source`, a PDF filename and figures. Give each PNG descriptive alt text and a caption. A study needs at least one PDF or figure. Every file has to be present in that study’s folder. The server exposes only entries explicitly marked public.

The first visible group leads the homepage. Optional `collection` and positive integer `sequence` fields place related studies together in reading order. Only visible items contribute to navigation and previous/next links. Use `short_title` (up to 45 characters) and `teaser` (up to 78) for the homepage. An optional `example` object takes `question`, `answer` and a one-based `figure` number. The answer can be expanded before following the evidence link. Figure links use `/research/<id>/#figure-1` and so on. Keep figure order stable across revisions.

The hero does not request the map, room illustrations, charts, paper files, game or reader code on first load. The no-script layout uses the smallest prints. Keep only local scripts and images. There are no third-party fonts or runtime packages.

## Verify

```sh
python3 tests/visibility.py
node --test tests/game/rules.test.mjs
python3 -m venv .venv
.venv/bin/python -m pip install playwright==1.66.1
.venv/bin/python -m playwright install chromium webkit
.venv/bin/python tests/browser.py http://127.0.0.1:8787/
.venv/bin/python tests/ink.py http://127.0.0.1:8787/
.venv/bin/python tests/game/browser.py
.venv/bin/python tests/game/opening.py
.venv/bin/python tests/game/walkthrough.py
```

The site suite checks keyboard focus, timing, touch, scrolling, reduced motion, no-script navigation, multiple viewport sizes, figures, game turns and request failures. For live checks over HTTPS, pass `--no-screenshots` to the site suite and omit `--out` from the game checks. Playwright 1.66.1 injects a temporary inline stylesheet when taking a WebKit screenshot. The production policy disallows inline styles. Capture screenshots with the local build, or use video recording on the live site. See [game checks](tests/game/README.md) for seeded full-game tests. The playable board has a small browser opponent and no server-side player state.

## Sources and credits

- The [SupportOps Universe results](https://github.com/HenryDeGrasse/supportops-universe/blob/72fc5e76986dda8d4a4507191db80cd9e66c97fb/docs/results.md) and [credit example](https://github.com/HenryDeGrasse/supportops-universe/blob/72fc5e76986dda8d4a4507191db80cd9e66c97fb/docs/demo_walkthrough.md) support the original research note. To regenerate the note, install Poppler for `pdftoppm`. Use the command below for the tested Python packages. It verifies a pinned public input and writes the PDF and charts. Review the narrative and the follow-up example separately if the upstream measurement changes.
- [Bend draft PR #1944](https://github.com/bendlang/bend/pull/1944) includes the compiler patch and timing protocol.
- The artwork uses a [detail of Michelangelo’s The Creation of Adam](https://commons.wikimedia.org/wiki/File:Creation_of_Adam_%28Michelangelo%29_Detail.jpg). The glyph grids and adapted drawing engine come from [0xSero/ascii-art](https://github.com/0xSero/ascii-art/tree/6ef99526ebe0d9240fe674cf9a037e53c7a446c0). See the [MIT notice](src/engine-LICENSE.txt).
- The Library, Observatory and Water Garden are built in Blood using Kevin Ngo’s [Gothic World](https://github.com/kevintngo/gothic-world) tools. See the [scene code and rendering notes](tools/ink/) and [MIT license](public/assets/art/gothic-world-LICENSE.txt). The game draws its own perspective board and pieces on Canvas.
- Instrument Serif, Manrope and JetBrains Mono are bundled under their respective SIL Open Font Licenses. See [the font directory](public/assets/fonts).


### Rebuild the SupportOps note

```sh
uv run --no-project --python 3.12 --with reportlab==5.2.0 --with fonttools==4.69.1 --with brotli==1.2.1 python tools/brief.py
```

For an offline input, append the local path to the same public `reports/browser_interface_pilot_v3/results.json`. The generator pins the issue date with `SOURCE_DATE_EPOCH` so export time does not change the embedded font timestamps. Update the date when revising the content. The deployment uses the reviewed PDF and images committed here.
