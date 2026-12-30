"""Play complete games through the visible controls on both browser engines."""
import argparse
import json
from playwright.sync_api import sync_playwright
from browser import serve, observe

# Favor each seat in one repeatable walkthrough. The game remains unmodified.
STREAM = """
([ivoryStarts,seed]) => {
  let call = 0;
  Math.random = () => {
    const pair = Math.floor(call++/2);
    const higher = (pair % 2) === 0;
    if (pair === 0) return (call === 1) === ivoryStarts ? .94 : .18;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (higher ? .48 : 0) + .51 * (seed / 4294967296);
  };
}
"""
PLAY = """
async () => {
  const get = id => document.getElementById(id);
  const pause = ms => new Promise(resolve => setTimeout(resolve,ms));
  const stats = {moves:0, passes:0, entries:0, off:0, doubles:0, turns:0};
  const initial = get('steps').parentElement.getBoundingClientRect().top;
  get('primary').click();
  for (let i=0; i<1200; i++) {
    if (document.documentElement.scrollWidth > innerWidth) throw Error('Horizontal overflow');
    const text = get('status').textContent;
    const drift = get('steps').parentElement.getBoundingClientRect().top-initial;
    if (Math.abs(drift)>1 || get('tools').getBoundingClientRect().bottom>innerHeight+1) {
      throw Error('Shifted controls during '+text+' with '+get('dice').textContent+' by '+drift);
    }
    if (['You win!', 'Computer wins'].includes(text)) {
      const seat = text === 'You win!' ? 'human' : 'computer';
      if (get(seat).querySelector('.off').textContent !== '15/15 off') throw Error('Invalid winner');
      return {...stats, text, end:get('message').textContent};
    }
    if (!get('moves').hidden) {
      const first = document.querySelector('#board .source');
      if (!first) throw Error('Missing legal source');
      const entry = first.dataset.point === '25';
      first.click();
      const target = document.querySelector('.off.target, #board .target');
      if (!target) throw Error('Missing destination');
      if (entry) stats.entries++;
      if (target.dataset.point==='0') stats.off++;
      target.click();
      stats.moves++;
    } else if (get('primary').disabled) {
      const start = Date.now();
      do {
        if (Date.now() - start > 3500) throw Error('Computer stalled');
        await pause(25);
      } while (get('primary').disabled);
    } else {
      if (text === 'No legal moves') stats.passes++;
      if (text === 'Your roll') stats.turns++;
      get('primary').click();
      if (get('dice').classList.contains('four')) stats.doubles++;
    }
  }
  throw Error('Runaway game');
}
"""
def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', help='Optional full /play/ URL')
    args = parser.parse_args()
    with serve(args.url) as url, sync_playwright() as pw:
        for name in ('chromium','webkit'):
            with getattr(pw, name).launch() as browser:
                for starts in (True,False):
                    page = browser.new_page(viewport={'width':375, 'height':667},
                        has_touch=True, is_mobile=True, reduced_motion='reduce')
                    issues = observe(page,url)
                    page.goto(url)
                    page.evaluate('document.fonts.ready')
                    page.evaluate(STREAM,[starts,1])
                    stats = page.evaluate(PLAY)
                    assert stats['text'] == ('You win!' if starts else 'Computer wins'), stats
                    assert stats['entries'] and stats['doubles'], stats
                    if starts: assert stats['passes'] and stats['off'] == 15, stats
                    assert not issues, issues
                    print(name, json.dumps(stats), flush=True)
                    page.locator('#primary').click()
                    assert page.locator('#status').text_content() == 'Opening roll'
                    page.close()

if __name__ == '__main__': main()
