"""Exercise a rendered site, locally or over HTTPS. No external links followed."""
import argparse, json, time
from pathlib import Path
from urllib.parse import urlsplit, urljoin
from playwright.sync_api import sync_playwright

parser=argparse.ArgumentParser()
parser.add_argument('url')
parser.add_argument('--output',type=Path,default=Path('.review'))
parser.add_argument('--engine',choices=['chromium','webkit','both'],default='both')
parser.add_argument('--no-screenshots',action='store_true',help='Exercise strict policies without Playwright screenshot styles.')
args=parser.parse_args()
base=args.url.rstrip('/')+'/'
out=args.output
out.mkdir(exist_ok=True,parents=True)
details={}
def check(condition, name):
    if not condition:
        raise AssertionError(name)
    evidence['checks'].append(name)

pending={}
def loaded(pg):
    # Give each requested transfer a chance to finish before the test navigates
    # away. Broken URLs and cancelled requests are still recorded as failures.
    pg.wait_for_timeout(55)
    pg.evaluate('document.fonts.ready')
    limit=time.monotonic()+14
    while pending[pg]:
        if time.monotonic()>=limit:raise AssertionError([r.url for r in pending[pg]])
        pg.wait_for_timeout(25)

def open_page(width=1440,height=900,*,route='',touch=False,js=True,reduce=False,opening=False):
    initial=True
    pg=browser.new_page(viewport={'width':width,'height':height},is_mobile=touch,has_touch=touch,
         device_scale_factor=2 if touch else 1, java_script_enabled=js,reduced_motion='reduce' if reduce else 'no-preference')
    pg.set_default_timeout(11000)
    pending[pg]=set()
    def watch(r):
        if r.status>=400: evidence['issues'].append([r.url,r.status])
    def request(r):
        pending[pg].add(r)
        if r.url.startswith(('https:','http:')):
            if not r.url.startswith(base):
                evidence['issues'].append(['external request',r.url])
            if not route and initial:
                evidence['landing_requests' if js else 'fallback_requests'].add(urlsplit(r.url).path)
    pg.on('response',watch)
    pg.on('request',request)
    pg.on('requestfinished',lambda r:pending[pg].discard(r))
    pg.on('requestfailed',lambda r:pending[pg].discard(r))
    pg.on('pageerror',lambda err:evidence['issues'].append(['exception',str(err)]))
    pg.on('console',lambda msg:evidence['issues'].append([msg.type,msg.text[:280]]) if msg.type in ('warning','error') else None)
    pg.on('requestfailed',lambda req:evidence['issues'].append(['failed',req.url,req.failure]))
    if opening:
        pg.add_init_script('''{const rolls=[0.9,0.04];const rnd=Math.random;Math.random=()=>rolls.length?rolls.shift():rnd()}''')
    pg.goto(urljoin(base,route or 'city/'),wait_until='load')
    pg.evaluate('document.fonts.ready')
    if not route and js:
        pg.wait_for_timeout(110)
        initial=False
    elif not route:
        initial=False
    check(pg.evaluate('document.documentElement.scrollWidth<=innerWidth'),f'no overflow {width}x{height} {route}')
    return pg

def snap(pg,name,full=False):
    if args.no_screenshots:
        return
    # An async decode may be one frame behind the decoded dimensions in WebKit.
    if not name.startswith('fallback-') and name not in ('compass','assembling','upright','failed'):
        pg.evaluate("""async () => {
          const visible = [...document.images].filter(i => {
            const r=i.getBoundingClientRect()
            return r.bottom>0 && r.top<innerHeight && i.src
          })
          await Promise.all(visible.map(i=>i.decode()))
          await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
        }""")
    pg.screenshot(path=out/f'{engine}-{name}.png', full_page=full,scale='css')

def wait_for(pg, condition, timeout=11):
    # Poll from the runner so script-src can stay strict on the deployed page.
    end=time.monotonic()+timeout
    while not pg.evaluate(condition):
        if time.monotonic()>end:
            state=pg.evaluate('[location.hash,scrollY,document.activeElement.tagName,document.activeElement.id,document.activeElement.className,document.body.className]')
            raise AssertionError(f'timed out waiting for {condition} in {state}')
        pg.wait_for_timeout(18)

def finish(pg):
    wait_for(pg,"location.hash==='#work' && !document.body.classList.contains('flying')")
    check(pg.evaluate("Math.abs(document.querySelector('#work').getBoundingClientRect().top-parseFloat(getComputedStyle(document.querySelector('#work')).scrollMarginTop))<2"),'work at top')
    check(pg.evaluate('document.activeElement.id==="work-title"'),'work heading focused')

def home(pg):
    pg.locator('[data-home]').click()
    wait_for(pg,'scrollY===0')
    pg.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')

def in_motion(pg):
    return pg.evaluate("document.body.classList.contains('flying')")

def main():
    global current
    pg=current=open_page()
    check(pg.evaluate("document.getElementById('art').dataset.marks==='4859' && document.body.classList.contains('lit')"),'full hand scene')
    check(pg.evaluate("""document.fonts.check('110px "Instrument Serif"') && document.fonts.check('italic 110px "Instrument Serif"')"""),'heading fonts')
    snap(pg,'opener')
    pg.keyboard.press('Space')
    check(in_motion(pg),'Space starts the compass')
    wait_for(pg,'!!window.Hill?.module?.pointOnDrawing(.5)')
    wait_for(pg,"document.body.classList.contains('landing')")
    finish(pg)
    # Measure a second standalone run, excluding page load, rounding and final cleanup.
    snap(pg,'work')
    home(pg)
    pg.locator('body').evaluate('()=>document.activeElement.blur()')
    start=time.monotonic()
    pg.keyboard.press('Space')
    wait_for(pg,"document.body.classList.contains('landing')")
    sec=round(time.monotonic()-start,3)
    evidence['seconds_to_land']=sec
    check(2.65<=sec<4.1,'short Space lands in about 3 seconds')
    finish(pg)
    def paths(tab):
        return tab.locator('.paths a')
    check(paths(pg).count()==3,'three text paths available')
    # On macOS WebKit follows the system's Option-Tab preference for links.
    pg.keyboard.press('Alt+Tab' if engine=='webkit' else 'Tab')
    check(pg.evaluate("document.activeElement.matches('.paths a:first-child')"),'keyboard skips duplicate map markers')
    for key in ['research','engineering','garden']:
        pg.locator(f'.path[href="#{key}"]').press('Enter')
        wait_for(pg,f"location.hash==='#{key}'")
        check(pg.locator('#'+key).evaluate("el=>el.getBoundingClientRect().top>=document.querySelector('header').offsetHeight-2"),key+' clears header')
        view={'research':'library','engineering':'observatory','garden':'garden'}[key]
        wait_for(pg, f"document.querySelector('.plate').dataset.view==='{view}'")
        pg.wait_for_timeout(760)
        if key=='research' and pg.locator('#supportops summary').count():
            pg.locator('#supportops summary').press('Enter')
            check(pg.locator('#supportops details[open] a').is_visible(),'inspect the refund record')
            snap(pg,'case')
            pg.locator('#supportops summary').press('Enter')
        if key=='engineering':
            pg.locator('[value="exact"]').check()
            check(pg.locator('.outcome .changed').is_visible(),'reorder matching branches')
            pg.locator('[value="original"]').check()
            check(pg.locator('.outcome .original').is_visible(),'restore original branch priority')
        if key=='garden':
            check(pg.locator('#garden .actions a[href^="/play/"]').count()==2,'exercise and full-game paths')
        snap(pg,key+'-room')
        pg.locator('.topbar a[href="#work"]').last.click()
        finish(pg)
    loaded(pg)
    check(pg.locator('.painting[aria-busy=false]').count()==1,'continuous city and its cast decoded')
    home(pg)
    pg.locator('.credit').click()
    pg.locator('dialog[open] #art-notes').wait_for()
    pg.locator("dialog .byline a").first.focus()
    pg.keyboard.press('Space')
    check(not in_motion(pg),'Space ignored inside dialog')
    pg.locator('dialog button').click()
    wait_for(pg,"document.activeElement.matches('.credit')")
    # Move focus ahead of the queued close listener on purpose. A late
    # focus restore must not redirect the next key to the credits.
    pg.locator('.credit').click()
    pg.evaluate("""()=>{document.querySelector('#detail').close();document.querySelector('#enter').focus()}""")
    wait_for(pg,"document.querySelector('.cases #art-notes')!==null")
    check(pg.evaluate("document.activeElement.id==='enter' && scrollY<8"),'respect focus after rapid dialog close')
    pg.keyboard.down('Space')
    pg.wait_for_timeout(865)
    check(in_motion(pg),'holding the key does not skip the press')
    snap(pg,'compass')
    pg.mouse.move(1198,711)
    pg.keyboard.up('Space')
    pg.wait_for_timeout(1300)
    snap(pg,'assembling')
    finish(pg)
    home(pg)
    pg.locator('#enter').press('Enter')
    wait_for(pg,"document.body.classList.contains('flying')")
    pg.keyboard.press('Escape')
    finish(pg)
    home(pg)
    pg.locator('#enter').focus()
    pg.keyboard.press('Space')
    wait_for(pg,"document.body.classList.contains('flying')")
    pg.keyboard.press('Tab')
    finish(pg)
    home(pg)
    pg.mouse.click(675,465)
    check(in_motion(pg),'pointer starts')
    pg.locator('.topbar nav a[href="#work"]').click()
    finish(pg)
    home(pg)
    pg.mouse.move(580,450)
    pg.wait_for_timeout(100)
    pg.mouse.wheel(0,360)
    wait_for(pg,'scrollY>120')
    check(not in_motion(pg),'native scroll bypass')
    home(pg)
    pg.locator('#enter').click()
    pg.mouse.move(530,425)
    pg.wait_for_timeout(100)
    pg.mouse.wheel(0,290)
    wait_for(pg,"scrollY>100&&!document.body.classList.contains('flying')")
    check(pg.evaluate('scrollY<innerHeight'),'scroll cancels flight')
    for name in ('research','about'):
        pg.locator(f'.topbar nav a[href="#{name}"]').click()
        pg.wait_for_timeout(310)
        box=pg.locator('#'+name+'-title').bounding_box()
        check(box['y']>=60 and box['y']<pg.viewport_size['height']*.72, name+' clears navigation')
        snap(pg,name)
    loaded(pg)
    pg.close()
    pg=current=open_page(390,844,touch=True)
    check(pg.locator('#enter .mobile').is_visible(),'touch control')
    snap(pg,'phone')
    pg.touchscreen.tap(198,422)
    pg.wait_for_timeout(1740)
    check(in_motion(pg) and pg.evaluate('innerHeight>innerWidth'),'upright arrival')
    snap(pg,'upright')
    finish(pg)
    snap(pg,'phone-work')
    pg.locator('.pin[href="#research"]').tap()
    wait_for(pg,"location.hash==='#research'")
    snap(pg,'phone-case')
    pg.locator('.topbar nav a[href="#work"]').tap()
    finish(pg)
    pg.locator('.path[href="#garden"]').tap()
    loaded(pg)
    pg.locator('#garden .actions a[href="/play/#opening"]').tap()
    pg.locator('#steps button[value="8"]').wait_for()
    for point in [8,5,6,5]:
        pg.locator(f'#steps button[value="{point}"]').tap()
    check(pg.locator('#status').inner_text()=='You made point 5!', 'solve one turn from the map')
    snap(pg,'phone-solved')
    loaded(pg)
    pg.locator('header .home').tap()
    pg.wait_for_url("**/#garden",wait_until="load")
    wait_for(pg,"location.hash==='#garden'")
    check(not in_motion(pg),'game returns directly to the garden')
    home(pg)
    pg.locator('#enter').tap()
    wait_for(pg,"document.body.classList.contains('flying')")
    pg.keyboard.press('Escape')
    finish(pg)
    home(pg)
    if engine=='chromium':
        cdp=pg.context.new_cdp_session(pg)
        for ev,y in [('touchStart',599)]+[('touchMove',v) for v in (560,509,480,412,350,293,210)]+[('touchEnd',0)]:
            cdp.send('Input.dispatchTouchEvent',{'type':ev,'touchPoints':[{'x':170,'y':y}] if y else []})
    else:
        # WebKit's Playwright port exposes tap, not a native drag. Verify pan-y,
        # cancellation and scrolling without substituting a timed tap for a swipe.
        check(pg.evaluate("getComputedStyle(document.getElementById('art')).touchAction.includes('pan-y')"),'WebKit native pan-y allowed')
        pg.evaluate("""()=>{const art=document.querySelector('#art');
          for (const e of ['pointerdown','pointermove','pointercancel'])
            art.dispatchEvent(new PointerEvent(e,{pointerType:'touch',isPrimary:true,pointerId:12,bubbles:true,clientX:160,clientY:e==='pointerdown'?599:215}));
          scrollBy(0,351)}""")
    pg.wait_for_timeout(530)
    check(pg.evaluate('scrollY>90') and not in_motion(pg),'touch scroll cancels hold timer')
    loaded(pg)
    pg.close()
    for w,h,touch in [(1100,720,False),(375,812,True),(667,375,True)]:
        pg=current=open_page(w,h,touch=touch,reduce=True)
        check(pg.locator('#enter .direct').is_visible(),'reduced motion CTA')
        if touch:pg.locator('#enter').tap()
        else:pg.keyboard.press('Space')
        check(not in_motion(pg) and pg.evaluate('location.hash')=='#work','reduced motion direct navigation')
        loaded(pg)
        pg.close()
        pg=current=open_page(w,h,touch=touch,js=False)
        check(pg.locator('.still svg').is_visible(),'static hands without JS')
        check(pg.locator('h1').bounding_box()['y']>=pg.locator('header').bounding_box()['height']-1,'no-JS heading clears header')
        snap(pg,'fallback-'+str(w))
        pg.locator('#enter').click()
        pg.wait_for_url('**/#work')
        pg.locator('.path[href="#engineering"]').click()
        pg.wait_for_url('**/#engineering')
        check(pg.locator('#engineering-title').is_visible(),'plain section anchors without JS')
        pg.locator('[value="exact"]').check()
        check(pg.locator('.outcome .changed').is_visible(),'branch example without JS')
        pg.locator('.path[href="#research"]').click()
        loaded(pg)
        pg.locator('#research .actions a').first.click()
        pg.wait_for_url('**/research/*/')
        check(pg.locator('.study .actions a').count()>0,'static reader and resources')
        img=pg.locator('.study .zoom img').first
        img.scroll_into_view_if_needed()
        wait_for(pg,"document.querySelector('.study .zoom img').naturalWidth>0")
        check(pg.locator('.study .zoom').first.get_attribute('href')==img.get_attribute('src'),'full figure without JS')
        loaded(pg)
        pg.close()
    for w,h in [(320,568),(568,320),(667,375),(740,360),(360,800),(430,932),(674,820),(768,1024),(844,390),(1024,768),(1366,768),(1920,1080),(2560,1080)]:
        pg=current=open_page(w,h,touch=w<900)
        checks=pg.evaluate("""()=>{const r=s=>document.querySelector(s).getBoundingClientRect(),
          go=r('#enter'), hero=r('#home'), title=r('.headline'), logo=r('.brand'),nav=r('nav'),credit=r('.edges a');
          return [go.top>hero.height*.6,title.bottom<hero.height*.42,logo.right<nav.left,
           go.bottom<=hero.bottom,go.right<innerWidth,credit.top>go.bottom||credit.right<go.left]}""")
        check(all(checks),f'opener geometry {w}x{h} {checks}')
        pg.locator('nav a[href="#work"]').click()
        wait_for(pg,"!!document.querySelector('.painting[aria-busy=false]')")
        check(pg.evaluate("document.documentElement.scrollWidth<=innerWidth"),'no map overflow')
        if w in (320,375,390,430,768,844,1024,1366,1920):
            check(pg.evaluate("document.querySelector('.paths').getBoundingClientRect().bottom<=innerHeight+1"),f'all paths in view {w}x{h}')
        if w in (320,768,1366):snap(pg,'work-'+str(w))
        loaded(pg)
        pg.close()
    check(not any('/play/' in p or '/research/' in p or p.endswith(('.pdf','.png')) for p in evidence['landing_requests']), 'no lazy-route payloads on landing')
    check(not any('/assets/art/' in p or '/assets/pdf/' in p or '/assets/sound/' in p or 'book.js' in p or 'reader.js' in p for p in evidence['landing_requests']), 'map waits for intent across viewports')
    check(all(p.endswith('city-still.webp') for p in evidence['fallback_requests'] if '/art/' in p), 'bounded illustrated no-JS fallback')
    pg=current=open_page()
    requests=pg.evaluate("performance.getEntriesByType('resource').map(e=>e.name)")
    check(not any('/assets/art/' in p or '/assets/pdf/' in p or '/assets/sound/' in p or 'book.js' in p or 'reader.js' in p for p in requests), 'no plates or reader on fresh opening')
    pg.locator('.topbar nav a[href="#work"]').click()
    finish(pg)
    wait_for(pg,"sessionStorage.getItem('visited-map')==='yes'")
    loaded(pg)
    pg.goto(base+'research/')
    loaded(pg)
    pg.goto(base+'city/')
    wait_for(pg,"location.hash==='#work'")
    check(pg.evaluate("scrollY>0"),'repeat visit lands on the map')
    loaded(pg)
    pg.goto(base+'city/#engineering')
    check(pg.evaluate("location.hash==='#engineering'"),'return does not override a deep link')
    loaded(pg)
    pg.close()
    for w,h,touch in [(1440,900,False),(390,844,True)]:
        pg=current=open_page(w,h,touch=touch,route='research/supportops/')
        pg.evaluate("Promise.all(Array.from(document.images,i=>{i.loading='eager';return i.decode()}))")
        check(pg.evaluate('Array.from(document.images).every(i=>i.naturalWidth>0)'),'study images rendered')
        snap(pg,'study-'+str(w),True)
        pg.locator('a[href="#figures"]').first.click()
        pg.locator('a[href="#figure-2"]').first.click()
        wait_for(pg,"location.hash==='#figure-2'")
        inspect=pg.locator('#figure-2 button')
        inspect.tap() if touch else inspect.press('Enter')
        pg.locator('dialog.viewer[open]').wait_for()
        pg.get_by_label('Zoom in',exact=True).click()
        check(pg.evaluate("document.querySelector('.viewport').scrollWidth>document.querySelector('.viewport').clientWidth"),'zoom dense figure')
        viewport=pg.locator('.viewport')
        viewport.focus()
        left=viewport.evaluate('node=>node.scrollLeft')
        pg.keyboard.press('ArrowLeft')
        check(viewport.evaluate('node=>node.scrollLeft')<left,'pan a chart with arrow keys')
        snap(pg,'figure-'+str(w))
        pg.keyboard.press('0')
        check(pg.locator('.viewer [role=status]').inner_text()=='Entire figure','keyboard fit')
        pg.keyboard.press('Escape')
        check(pg.locator('.viewer[open]').count()==0,'close figure reader')
        if not touch:
            check(pg.evaluate("document.activeElement.matches('#figure-2 button')"),'viewer returns to original control')
        loaded(pg)
        pg.close()
        pg=current=open_page(w,h,touch=touch,route='play/',opening=True,reduce=True)
        check(pg.locator('.point').count()==24,'all board points')
        snap(pg,'play-'+str(w))
        act=lambda s: pg.locator(s).first.tap() if touch else pg.locator(s).first.press('Enter')
        act('#help')
        pg.locator('dialog[open]').wait_for()
        pg.keyboard.press('Escape')
        act('#primary')
        pg.locator('#moves').wait_for()
        snap(pg,'roll-'+str(w))
        act('#moves')
        act('#choices button')
        act('#undo')
        for _ in range(2):
            act('#moves')
            act('#choices button')
        act('#primary')
        pg.get_by_text('Your roll',exact=True).wait_for(timeout=12000)
        check('Your roll' in pg.locator('#status').inner_text(),'human move, undo and opponent reply')
        act('#reset')
        act('button[value="reset"]')
        pg.get_by_text('Opening roll',exact=True).wait_for()
        check('Opening roll' in pg.locator('#status').inner_text(),'reset board')
        loaded(pg)
        pg.close()
    pg=current=open_page(390,844,touch=True,js=False,route='play/')
    check('javascript' in pg.locator('body').inner_text().lower(),'no-script play guidance')
    loaded(pg)
    pg.close()

with sync_playwright() as pl:
    for engine in (('chromium','webkit') if args.engine=='both' else (args.engine,)):
        browser=getattr(pl,engine).launch()
        current=None
        evidence=details[engine]={'version':browser.version,'checks':[],'issues':[],'landing_requests':set(),'fallback_requests':set()}
        try:
            main()
            check(not evidence['issues'],str(evidence['issues']))
        except Exception:
            if current and not current.is_closed():snap(current,'failed')
            raise
        finally:
            browser.close()
            evidence['landing_requests']=sorted(evidence['landing_requests'])
            evidence['fallback_requests']=sorted(evidence['fallback_requests'])
            (out/'results.json').write_text(json.dumps(details,indent=2)+'\n')
            print(engine,browser.version,len(evidence['checks']),evidence['issues'],flush=True)
