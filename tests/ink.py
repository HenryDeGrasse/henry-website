"""Inspect the moving ink in a browser. Compatible with a strict production CSP."""
import argparse
import json
import time
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('url')
parser.add_argument('--output', type=Path, default=Path('.review/ink.json'))
parser.add_argument('--engine', choices=['chromium', 'webkit', 'both'], default='both')
args = parser.parse_args()
base = args.url.rstrip('/') + '/'

# Compare pixels in the actual canvas, including alpha. No test hooks or inline
# styles are needed. Downsample to keep the CPU cost of readback small.
SAMPLE = """els=>els.map(el=>{
  const c=document.createElement('canvas');
  c.width=226;c.height=184;
  const context=c.getContext('2d',{willReadFrequently:true});
  context.drawImage(el,0,0,c.width,c.height);
  const data=new Uint32Array(context.getImageData(0,0,c.width,c.height).data.buffer);
  let k=0, n=0;
  for (const v of data) if(v) {k=Math.imul(k^v,16777619);n++}
  return [k,n]
})"""


def exercise(browser, engine, width, height, *, mode='default'):
    touch = width < 700
    disabled = mode == 'reduced'
    page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=touch,
                            is_mobile=touch, device_scale_factor=2 if touch else 1,
                            reduced_motion='reduce' if disabled else 'no-preference')
    page.set_default_timeout(12000)
    paths, issues, passed = [], [], []
    item = dict(engine=engine, version=browser.version, size=[width, height],
                mode=mode, checks=passed, issues=issues)
    results.append(item)
    page.on('request', lambda r: paths.append(urlsplit(r.url).path)
            if r.url.startswith(base) else issues.append('external request'))
    page.on('requestfailed', lambda r: issues.append([r.url, r.failure]))
    page.on('pageerror', lambda e: issues.append(['exception', str(e)]))
    page.on('response', lambda r: issues.append([r.status, r.url]) if r.status >= 400 else None)
    page.on('console', lambda m: issues.append([m.type, m.text[:250]]) if m.type in ('error', 'warning') else None)

    def check(ok, label):
        if not ok:
            raise AssertionError(f'{engine} {width} {mode} failed {label}')
        passed.append(label)

    def until(expression):
        deadline = time.monotonic() + 13
        while not page.evaluate(expression):
            if time.monotonic() > deadline:
                raise AssertionError(f'{engine} {width} {mode} timed out waiting for {expression}')
            page.wait_for_timeout(40)

    def act(selector):
        el = page.locator(selector)
        el.tap() if touch else el.click()

    def frames(selector='.hill canvas'):
        return page.locator(selector).evaluate_all(SAMPLE)

    def fit():
        return page.evaluate("""() => {
            const e=document.querySelector('#folio');
            const ok=Array.from(e.querySelectorAll('button,a,.field')).every(x=>{
                const r=x.getBoundingClientRect();
                return r.width>0 && r.left>=-1 && r.right<=innerWidth+1 && r.y>=-1 && r.bottom<=innerHeight+1
            })
            return ok && e.scrollWidth<=e.clientWidth && e.scrollHeight<=e.clientHeight+1
        }""")

    def high():
        return [x for x in paths if x.endswith(('-cast.webp', '-2976.webp'))]

    page.goto(base + '#work')
    page.locator('.hill .expand').wait_for()
    page.wait_for_load_state('networkidle')
    check(not high(), 'closeups deferred')
    check(not any(x.startswith(('/research/', '/play/')) for x in paths), 'no studies or game on the map')
    if disabled:
        check(page.locator('.hill .stillness.paused').count() == 1 and not frames(),
              'reduced motion shows complete static plates')
        check(all(x.endswith('-still-640.webp') for x in paths if '/art/' in x), 'no automatic motion data')
        act('.hill .stillness')
    until("""[...document.querySelectorAll('.hill canvas')].length===3 &&
         [...document.querySelectorAll('.hill img')].every(i=>i.complete && i.naturalWidth && getComputedStyle(i).opacity==='1')""")
    page.wait_for_timeout(420)
    before = frames()
    page.wait_for_timeout(635)
    after = frames()
    check(len(before) == 3 and all(a[1]>10 and a[0]!=b[0] for a,b in zip(before,after)),
          'all three rooms visibly move')
    act('.hill .stillness')
    page.wait_for_timeout(160)
    frozen = frames()
    page.wait_for_timeout(380)
    check(frozen == frames(), 'pause freezes every room')
    if disabled:
        page.emulate_media(reduced_motion='no-preference')
        until("!document.querySelector('.hill .paused')")
        page.emulate_media(reduced_motion='reduce')
        until("!!document.querySelector('.hill .paused')")
        check(True, 'motion preference changes applied')
    if touch:
        act('.hill .expand')
    else:
        page.locator('.hill .expand').focus()
        page.keyboard.press('Enter')
    page.locator('#folio[open] .field').wait_for()
    page.wait_for_timeout(250)
    check(fit(), 'all tools in bounds')
    check(not high() and frames('#folio .paper')[0][1]>500, 'whole map has ink and no closeup transfer')
    check(page.evaluate("document.activeElement.closest('#folio')!==null"), 'focus enters the drawing')
    field = page.locator('.field')
    rect = field.bounding_box()
    x,y = (rect['x']+rect['width']/2, rect['y']+rect['height']/2)
    dx = min(rect['width']*.97, rect['height']*.97*7100/4790)
    target = (x-.26*dx, y+.145*dx)
    if touch:
        page.touchscreen.tap(*target)
    else:
        page.mouse.click(*target)
    page.locator('[data-focus=library][aria-pressed=true]').wait_for()
    page.locator('.field[aria-busy=false]').wait_for()
    check(set(map(lambda n: Path(n).name, high())) == {'library-2976.webp', 'library-cast.webp'},
          'only the selected room loads large files')
    check(page.locator('#folio .visit').get_attribute('href') == '#research', 'library opens research')
    initial = frames('#folio .paper')
    if touch:
        if engine == 'chromium':
            cdp = page.context.new_cdp_session(page)
            for event, span in [('touchStart', 34), ('touchMove', 43), ('touchMove', 85), ('touchEnd', 0)]:
                touches = [dict(x=x+side*span,y=y,id=i) for i,side in enumerate([-1,1])] if span else []
                cdp.send('Input.dispatchTouchEvent', dict(type=event, touchPoints=touches))
                page.wait_for_timeout(60)
            check(page.locator('#folio.zoomed').count(), 'two-finger pinch')
        else:
            page.touchscreen.tap(x,y)
    else:
        page.keyboard.press('=')
        page.keyboard.press('+')
    page.wait_for_timeout(180)
    zoomed = frames('#folio .paper')
    check(initial!=zoomed, 'zoom changes the view')
    if touch and engine=='chromium':
        for event,xpos in [('touchStart',x),('touchMove',x-48),('touchMove',x-96),('touchEnd',None)]:
            cdp.send('Input.dispatchTouchEvent', dict(type=event, touchPoints=[dict(x=xpos,y=y)] if xpos else []))
            page.wait_for_timeout(44)
    else:
        page.mouse.move(x,y)
        page.mouse.down()
        page.mouse.move(x-80,y-23,steps=8)
        page.mouse.up()
    page.wait_for_timeout(180)
    check(zoomed!=frames('#folio .paper'), 'drag moves the drawing')
    page.keyboard.press('ArrowLeft')
    page.keyboard.press('0')
    page.wait_for_timeout(180)
    check(initial==frames('#folio .paper'), 'fit restores the original composition')
    act('#folio .redraw')
    page.wait_for_timeout(730)
    check(float(page.locator('#folio .paper').evaluate("e=>getComputedStyle(e).opacity"))<.65
          and frames('#folio .live')[0][1]>10, 'ink lines before the color returns')
    until("document.querySelector('#folio .paper').style.opacity==='1'")
    page.wait_for_timeout(570)
    act('#folio .stillness')
    for name in ('library','observatory','garden'):
        act('[data-focus='+name+']')
        page.locator('.field[aria-busy=false]').wait_for()
        page.wait_for_timeout(160)
        check(fit(), name+' tool geometry')
        first = frames('#folio .live')
        page.wait_for_timeout(480)
        check(first!=frames('#folio .live') and first[0][1]>10, name+' animation in focus')
    check(len(set(high()))==6,'each closeup has a full background and moving layer')
    if width==390:
        page.set_viewport_size({'width':height,'height':width})
        page.wait_for_timeout(240)
        check(fit() and frames('#folio .paper')[0][1]>500, 'rotate while inspecting a room')
        page.set_viewport_size({'width':width,'height':height})
        page.wait_for_timeout(230)
    page.keyboard.press('Escape')
    until("document.activeElement.matches('.hill .expand') && !document.querySelector('dialog[open]')")
    check(True,'Escape returns focus to the caller')
    act('.hill [data-room=library]')
    page.locator('[data-focus=library][aria-pressed=true]').wait_for()
    act('#folio .visit')
    until("!document.querySelector('dialog[open]') && location.hash==='#research'")
    page.wait_for_load_state('networkidle')
    check(page.locator('#research a.button').first.get_attribute('href').startswith('/research/'),
          'art does not block reading the study')
    check(not issues, 'no console or network issues')
    page.close()
    print(engine, width, mode, len(passed), 'checks', issues, flush=True)


results = []
try:
    with sync_playwright() as playwright:
        for name in ('chromium', 'webkit'):
            if args.engine not in (name, 'both'):
                continue
            with getattr(playwright, name).launch() as browser:
                for size in [(1440,900), (390,844), (320,568)]:
                    exercise(browser, name, *size, mode='reduced' if size[0]==320 else 'default')
finally:
    args.output.parent.mkdir(exist_ok=True, parents=True)
    args.output.write_text(json.dumps(results, indent=2)+'\n')
