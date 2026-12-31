# Henry deGrasse · Research and writing

[Home](https://henrydegrasse.xyz/) · [Research](https://henrydegrasse.xyz/research/) · [Writing](https://henrydegrasse.xyz/writing/) · [About and CV](https://henrydegrasse.xyz/about/) · [RSS](https://henrydegrasse.xyz/feed.xml)

The homepage, archive, notes and research use ordinary HTML. The small illustration beside the name opens [Meridian Hill](https://henrydegrasse.xyz/city/). On the front page, JavaScript turns on the lanterns after six in the evening using the visitor’s local time and forwards bookmarks from the earlier illustrated homepage. The pages are readable without it. Print the About page for a one-page work history.

## Explore Meridian Hill

On [the illustrated site](https://henrydegrasse.xyz/city/#home), press the compass between the fingertips or press Space. Letters leave the hands, trace the streets and settle into the heading. The sound option plays a short original score and quiet effects. **Enter silently** remembers your choice. Opening a URL never starts audio. The name in the corner links back to the plain index.

Scroll, swipe or choose [Work](https://henrydegrasse.xyz/city/#work) to bypass the opening. Escape skips the animation in progress. A direct link to a section, figure, paper or game skips the opening. A repeat visit in the same tab starts at the map. The footer returns to the hands.

As you scroll, the view moves from the piazza to the Library, the Observatory and the Garden. It pulls back at dusk. The numbers in the drawing and the adjacent text links take you directly to each section. **Explore** opens a larger view. Click, pinch or use + and − to zoom. Drag or use the arrow keys to move. Press 0 to fit and Escape to go back. Pause freezes the view at each stop. **Draw again** replays the pen strokes.

- In the Library, check a saved transaction. Tap the drawn book to [open the research note](https://henrydegrasse.xyz/research/supportops/#book). Each study has a plain HTML view, and each figure has its own link, full-size original and zoom controls.
- In the Observatory, swap the order of two branching rules and compare the results.
- In the Garden, [try one opening turn](https://henrydegrasse.xyz/play/#opening) or [play a full game](https://henrydegrasse.xyz/play/). The rule-based opponent runs in the browser. Change the camera, select a checker and destination, drag, or use the legal-move controls. An unfinished game can resume in the current tab.

## Read a paper

Choose **Open book** on the map, research index or study. The reader binds the actual PDF into a two-page spread on wide screens and shows one page at a time on phones. In a longer volume, swipe horizontally, use the arrows or enter a page number. Tap a page to enlarge it. Use + and − to change the scale, 0 to fit and Escape to close. **Study** returns to the HTML and **PDF** opens the original file.

The operating system’s reduced motion setting skips the entrance, camera travel and page turns. With JavaScript off, a complete still illustration, project links, HTML studies, PDFs and individual figures remain available.

## Run locally

Python 3.11 or newer is enough to build. Only serve the rendered directory.

```sh
python3 build.py
python3 verify.py
python3 -m http.server 8787 --bind 127.0.0.1 --directory dist
```

Open [the local site](http://127.0.0.1:8787/). The project uses root-relative URLs. Loading the HTML through a file URL will skip the assets. The opener has no dependencies on the paper files or the game.

## Ship an update

This branch, `portfolio`, is the release source. Changes to the original website on `master` have no effect here. The server checks the public branch every five minutes, rebuilds static assets from one commit and switches the site after validation. The server has its own trusted copy of the renderer and verifier. Changes to those Python files require a separate runtime update. Blood runs only on the artist’s machine.

1. Edit the templates, CSS, JS or manifest. Keep only material already cleared for public distribution in Git.
2. Run the build and checks, then inspect the result. For a study, add a directory under `public/research/<id>/` with its final PDF and PNG figures. List each file under a `public` paper in `manifest.json`. A study can have just figures. For the standalone browser game, update `public/play/` and the explicit game file list.
3. Commit and push to `portfolio`. The page, game, studies and linked files change together. A failed download or invalid release leaves the last complete version in place.

The manifest controls serving, never access to GitHub itself. Removing a file from the manifest cannot make a public commit private. Never upload working drafts, credentials, user records or raw traces. Put holdbacks elsewhere.

## Add a note

1. For a local article, put the approved HTML body in `src/notes/<id>.html`. The template provides the title and publication date. Use semantic HTML, including native MathML for equations. The [branch-order note](src/notes/first-match.html) is an example.
2. Add an object to `writing` in [manifest.json](manifest.json) with `visibility` set to `public`, a unique lowercase `id`, `title`, a one-sentence `summary` and an ISO publication `date` such as `2026-12-30`. To link directly to a published LessWrong post instead, set `external` to its full HTTPS post link and omit the local body. Set `site.lesswrong` to the profile URL only once it exists.
3. If the text relies on another public item, set `requires` to `compiler`, `game` or `study/<id>`. Withdrawing that dependency removes the note from the site and feed. Keep all unpublished writing outside this repository, including unlisted drafts.
4. Run the checks below and push the reviewed commit. The newest four notes appear on the homepage. The archive and RSS feed contain all published notes. The same build generates one permanent URL for each local article.

## Add a study

Keep one stable lower-case ID per study. Use the existing entry in `manifest.json` as the schema for `kind`, `title`, `summary`, `body`, optional GitHub `source`, a PDF filename and figures. Give each PNG descriptive alt text and a caption. A study needs at least one PDF or figure. Every file has to be present in that study’s folder. The server exposes only entries explicitly marked public.

The first two visible studies appear on the homepage. The first visible group leads the illustrated Library. Optional `collection` and positive integer `sequence` fields place related studies together in reading order. Only visible items contribute to navigation and previous/next links. Use `short_title` (up to 45 characters) and `teaser` (up to 78) for the homepage. An optional `example` object takes `question`, `answer` and a one-based `figure` number. The answer can be expanded before following the evidence link. Figure links use `/research/<id>/#figure-1` and so on. Keep figure order stable across revisions.

Each study gets a citation under `#cite` and a downloadable `cite.bib` at its own URL. The citation assumes a single-author note by Henry deGrasse. Confirm the byline before release. Supply the optional ISO `date` to include the year in BibTeX and the issue date in RSS. Undated studies have no inferred date. A `discussion` field can link a study to a published LessWrong post.

Adding a PDF also creates the book and its direct link at `/research/<id>/#book`. No separate page images are needed. The build encodes the approved file as a same-origin module for PDF.js and verifies byte equality with the downloadable PDF. This lets the reader work with the site’s restrictive network policy. The viewer and worker load on demand. Figures-only entries have no book.

For a companion paper, set the optional `game.study` field to the ID of a released study. **Read the paper** appears beside the game only when the game and that study are public and the study has a PDF. Removing either entry from the visible set also removes the link.

The opener does not request the city, charts, papers, game, audio or PDF renderer. All assets and fonts are self-hosted.

## Verify

```sh
python3 tests/visibility.py
node --test tests/game/rules.test.mjs
python3 -m venv .venv
.venv/bin/python -m pip install playwright==1.66.1
.venv/bin/python -m playwright install chromium webkit
.venv/bin/python tests/pages.py http://127.0.0.1:8787/
.venv/bin/python tests/browser.py http://127.0.0.1:8787/
.venv/bin/python tests/ink.py http://127.0.0.1:8787/
.venv/bin/python tests/book.py http://127.0.0.1:8787/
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
- Original music and effects were made with OpenAI Sound. The player loads the short score once per entrance and pauses it while the tab is hidden.
- [Mozilla PDF.js](https://github.com/mozilla/pdf.js) is bundled under the [Apache 2.0 license](public/assets/pdf/LICENSE.txt). The two unmodified files from `pdfjs-dist@6.5.438` are `legacy/build/pdf.min.mjs` and `legacy/build/pdf.worker.min.mjs`, installed as `core.js` and `worker.js` respectively. Verify the package integrity before updating and recheck the file pins in `verify.py`.


### Rebuild the SupportOps note

```sh
uv run --no-project --python 3.12 --with reportlab==5.2.0 --with fonttools==4.69.1 --with brotli==1.2.1 python tools/brief.py
```

For an offline input, append the local path to the same public `reports/browser_interface_pilot_v3/results.json`. The generator pins the issue date with `SOURCE_DATE_EPOCH` so export time does not change the embedded font timestamps. Update the date when revising the content. The deployment uses the reviewed PDF and images committed here.
