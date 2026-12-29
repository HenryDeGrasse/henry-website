# Backgammon checks

The browser loads the four files in `public/play/` and the site's shared fonts. `rules.js` implements legal turns and the rule-based opponent. `game.js` handles board interaction, dice and display. Each session starts a single game without a doubling cube. Reloading the page clears it.

Run these commands from the repository root. The checks passed with Node 25.6.1, Python 3.12 and Playwright 1.66.1.

```sh
node --test tests/game/rules.test.mjs
python3 -m playwright install chromium webkit
python3 tests/game/browser.py --out .review/game
python3 tests/game/walkthrough.py
```

The Python checks start temporary loopback servers by default. To check the installed site, append `--url` followed by the full HTTPS URL of its `/play/` page to either script. Screenshots are optional. All board state stays inside the browser tab.

- The rules suite covers forced entries, blocked rolls, hits, maximum dice usage, the higher die, doubles, bear-off, result types, opening symmetry and 100 seeded games.
- The browser check exercises keyboard, drag, tap, undo, move lists, the opponent’s reply, restart, compact screens, reduced motion and the JavaScript-disabled fallback. Uncaught exceptions, console errors, failed requests and external requests fail the check.
- The walkthrough drives the rendered controls through both winning and losing games on each browser. Its test-only dice sequences favor opposite seats so both endings, passes, bar entries and bearing off are reproducible. These scripts measure gameplay behavior only.
