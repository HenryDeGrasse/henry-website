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

def open_page(width=1440,height=900,*,route='',touch=False,js=True,reduce=False,opening=False):
    pg=browser.new_page(viewport={'width':width,'height':height},is_mobile=touch,has_touch=touch,
         device_scale_factor=2 if touch else 1, java_script_enabled=js,reduced_motion='reduce' if reduce else 'no-preference')
    pg.set_default_timeout(11000)
    def watch(r):
        if r.status>=400: evidence['issues'].append([r.url,r.status])
    def request(r):
        if r.url.startswith(('https:','http:')):
            if not r.url.startswith(base):
                evidence['issues'].append(['external request',r.url])
            if not route:
                evidence['landing_requests'].add(urlsplit(r.url).path)
    pg.on('response',watch)
    pg.on('request',request)
    pg.on('pageerror',lambda err:evidence['issues'].append(['exception',str(err)]))
    pg.on('console',lambda msg:evidence['issues'].append([msg.type,msg.text[:280]]) if msg.type in ('warning','error') else None)
    pg.on('requestfailed',lambda req:evidence['issues'].append(['failed',req.url,req.failure]))
    if opening:
        pg.add_init_script('''{const rolls=[0.9,0.04];const rnd=Math.random;Math.random=()=>rolls.length?rolls.shift():rnd()}''')
    pg.goto(urljoin(base,route),wait_until='load')
    pg.evaluate('document.fonts.ready')
    check(pg.evaluate('document.documentElement.scrollWidth<=innerWidth'),f'no overflow {width}x{height} {route}')
    return pg

def snap(pg,name,full=False):
    if args.no_screenshots:
        return
    pg.screenshot(path=out/f'{engine}-{name}.png', full_page=full,scale='css')

def wait_for(pg, condition, timeout=11):
    # Poll from the runner so script-src can stay strict on the deployed page.
    end=time.monotonic()+timeout
    while not pg.evaluate(condition):
        if time.monotonic()>end:
            raise AssertionError('timed out waiting for '+condition)
        pg.wait_for_timeout(18)

def finish(pg):
    wait_for(pg,"location.hash==='#work' && !document.body.classList.contains('flying')")
    check(pg.evaluate("Math.abs(document.querySelector('#work').getBoundingClientRect().top)<2"),'work at top')
    check(pg.evaluate('document.activeElement.id==="work-title"'),'work heading focused')

def home(pg):
    pg.locator('.brand').click()
    wait_for(pg,'scrollY===0')
    pg.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')

def in_motion(pg):
    return pg.evaluate("document.body.classList.contains('flying')")

def main():
    global current
    pg=current=open_page()
    check(pg.evaluate("markCount===4859 && document.body.classList.contains('lit')"),'full hand scene')
    check(pg.evaluate("""document.fonts.check('110px "Instrument Serif"') && document.fonts.check('italic 110px "Instrument Serif"')"""),'heading fonts')
    snap(pg,'opener')
    pg.keyboard.press('Space')
    wait_for(pg,'window.field.morph>0 && field.morph<1')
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
    for key in ['supportops','bend','backgammon']:
        opener=pg.locator('[data-detail="'+key+'"]')
        opener.click()
        check(pg.locator('dialog[open] #'+key).is_visible(),key+' dialog')
        pg.keyboard.press('Space')
        check(not in_motion(pg),'Space ignored inside dialog')
        if key=='supportops': snap(pg,'case')
        pg.keyboard.press('Escape')
        wait_for(pg,"document.activeElement.matches('.project')")
    home(pg)
    pg.locator('.credit').click()
    pg.locator('dialog[open] #art-notes').wait_for()
    pg.locator('dialog button').click()
    wait_for(pg,"document.activeElement.matches('.credit')")
    pg.locator('#enter').focus()
    pg.keyboard.down('Space')
    wait_for(pg,'field.spin>.6')
    pg.mouse.move(1198,711)
    wait_for(pg,'field.x>.3&&field.y>.2')
    check(pg.evaluate('field.morph===0'),'hold and steer orbit')
    snap(pg,'galaxy')
    pg.keyboard.up('Space')
    wait_for(pg,'field.morph>.8')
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
    pg.locator('nav a[href="#work"]').click()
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
        pg.locator(f'nav a[href="#{name}"]').click()
        pg.wait_for_timeout(310)
        box=pg.locator('#'+name+'-title').bounding_box()
        check(box['y']>=60 and box['y']<250, name+' clears navigation')
        snap(pg,name)
    pg.close()
    pg=current=open_page(390,844,touch=True)
    check(pg.locator('#enter .mobile').is_visible(),'touch control')
    snap(pg,'phone')
    pg.touchscreen.tap(198,422)
    wait_for(pg,'window.field.spin>.05')
    check(pg.evaluate('field.portrait>.95'),'portrait orbit')
    snap(pg,'upright')
    finish(pg)
    snap(pg,'phone-work')
    pg.locator('[data-detail="supportops"]').tap()
    pg.locator('dialog #supportops').wait_for()
    snap(pg,'phone-case')
    pg.locator('dialog button').tap()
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
    pg.close()
    for w,h,touch in [(1100,720,False),(375,812,True),(667,375,True)]:
        pg=current=open_page(w,h,touch=touch,reduce=True)
        check(pg.locator('#enter .direct').is_visible(),'reduced motion CTA')
        if touch:pg.locator('#enter').tap()
        else:pg.keyboard.press('Space')
        check(not in_motion(pg) and pg.evaluate('location.hash')=='#work','reduced motion direct navigation')
        pg.close()
        pg=current=open_page(w,h,touch=touch,js=False)
        check(pg.locator('.still svg').is_visible(),'static hands without JS')
        check(pg.locator('h1').bounding_box()['y']>=pg.locator('header').bounding_box()['height']-1,'no-JS heading clears header')
        snap(pg,'fallback-'+str(w))
        pg.locator('#enter').click()
        pg.wait_for_url('**/#work')
        pg.locator('[data-detail="bend"]').click()
        pg.wait_for_url('**/#bend')
        check(pg.locator('#bend-heading').is_visible(),'plain note anchors without JS')
        pg.close()
    for w,h in [(320,568),(568,320),(667,375),(740,360),(360,800),(430,932),(674,820),(768,1024),(844,390),(1024,768),(1366,768),(1920,1080),(2560,1080)]:
        pg=current=open_page(w,h,touch=w<900)
        checks=pg.evaluate("""()=>{const r=s=>document.querySelector(s).getBoundingClientRect(),
          go=r('#enter'), hero=r('#home'), title=r('.headline'), logo=r('.brand'),nav=r('nav'),credit=r('.edges a');
          return [go.top>hero.height*.6,title.bottom<hero.height*.42,logo.right<nav.left,
           go.bottom<=hero.bottom,go.right<innerWidth,credit.top>go.bottom||credit.right<go.left]}""")
        check(all(checks),f'opener geometry {w}x{h} {checks}')
        pg.locator('nav a[href="#work"]').click()
        if w in (320,768,1366):snap(pg,'work-'+str(w))
        pg.close()
    check(not any('/play/' in p or '/research/' in p or p.endswith(('.pdf','.png')) for p in evidence['landing_requests']), 'no lazy-route payloads on landing')
    for w,h,touch in [(1440,900,False),(390,844,True)]:
        pg=current=open_page(w,h,touch=touch,route='research/supportops/')
        pg.evaluate("Promise.all(Array.from(document.images,i=>{i.loading='eager';return i.decode()}))")
        check(pg.evaluate('Array.from(document.images).every(i=>i.naturalWidth>0)'),'study images rendered')
        snap(pg,'study-'+str(w),True)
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
        pg.close()
    pg=current=open_page(390,844,touch=True,js=False,route='play/')
    check('javascript' in pg.locator('body').inner_text().lower(),'no-script play guidance')
    pg.close()

with sync_playwright() as pl:
    for engine in (('chromium','webkit') if args.engine=='both' else (args.engine,)):
        browser=getattr(pl,engine).launch()
        current=None
        evidence=details[engine]={'version':browser.version,'checks':[],'issues':[],'landing_requests':set()}
        try:
            main()
            check(not evidence['issues'],str(evidence['issues']))
        except Exception:
            if current and not current.is_closed():snap(current,'failed')
            raise
        finally:
            browser.close()
            evidence['landing_requests']=sorted(evidence['landing_requests'])
            (out/'results.json').write_text(json.dumps(details,indent=2)+'\n')
            print(engine,browser.version,len(evidence['checks']),evidence['issues'],flush=True)
