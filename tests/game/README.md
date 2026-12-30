# Backgammon checks

The game loads five local files in `public/play/` and the site's shared fonts. The landing page links to the game without loading the board. There are no runtime packages or game servers.

- `/play/` starts a single game against a simple rule-based browser opponent. Ivory moves from point 24 down to 1. The opening roll chooses a starter. There is no doubling cube.
- `/play/#opening` sets up a separate 3–1 turn. Make point 5 by playing 8 → 5 and 6 → 5 in either order. Undo is available until the player ends a turn.
- The camera and game can survive a reload in the same tab via session storage. The opening exercise leaves a game in progress intact. With storage disabled, mode switching still works in memory until the page is reloaded.

`rules.js` implements legal turns and the opponent. `board.js` renders the board and projects the same camera onto the accessible point buttons. `game.js` handles control events, turn history, camera choice, guidance and recovery. Every saved turn is reconstructed from the initial position for that turn and checked against the legal move sequences.

Run these commands from the repository root with Node, Python and Playwright available. The checks passed with Node 25.6.1, Python 3.12 and Playwright 1.66.1.

```sh
node --test tests/game/rules.test.mjs
python3 -m playwright install chromium webkit
python3 tests/game/browser.py --out .review/game
python3 tests/game/opening.py --out .review/game
python3 tests/game/walkthrough.py
```

The Python checks start temporary loopback servers on unused ports. To test a staged site, append `--url` and the full URL of its `/play/` page. Screenshots are optional. Use an output directory outside `public/`. Each browser suite checks for uncaught errors, console errors, failed requests and external requests.

- The rules suite covers forced entries, blocked rolls, hits, maximum dice usage, the higher die, doubles, bear-off, result types, opening symmetry and 100 seeded games.
- The browser suite covers keyboard, drag, tap, undo, move lists, the opponent's reply, restart, compact portrait and landscape screens, reduced motion and the JavaScript-disabled fallback.
- The opening suite finds the actual painted stars and taps their projected locations. It tests both legal orders for making point 5, a different line, camera changes, turn recovery after reload, storage-disabled play and controls staying in place.
- The walkthrough drives the visible controls through winning and losing games at 375 × 667 on each browser. Test-only dice sequences favor opposite seats to exercise both endings, blocked rolls, bar entries and bearing off. It verifies the controls keep their position throughout play. These scripts measure gameplay behavior only.
