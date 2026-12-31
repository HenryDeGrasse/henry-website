"""Check gesture-only playback and the reader on a served site with its normal CSP."""
import argparse
import json
import time
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('url')
parser.add_argument('--output', type=Path, default=Path('.review/book.json'))
parser.add_argument('--engine', choices=['chromium', 'webkit', 'both'], default='both')
args = parser.parse_args()
base = args.url.rstrip('/')+'/'
results = []

# Observe the real, decoded audio buffers, without replacing the audio API.
SOUNDS = """{
 const proto=AudioBufferSourceNode.prototype, start=proto.start;
 window.played=[];
 proto.start=function(when,offset,duration){
   const result=start.apply(this,arguments);
   window.played.push([offset,duration,this.buffer.length,this.context.state]);
   return result;
 };
}"""


def exercise(browser, engine, width, height, mode):
    touch = width < 700
    reduced = mode == 'reduced'
    page = browser.new_page(viewport={'width':width,'height':height}, has_touch=touch, is_mobile=touch,
                            device_scale_factor=2 if touch else 1,
                            reduced_motion='reduce' if reduced else 'no-preference')
    page.add_init_script(SOUNDS)
    page.set_default_timeout(16000)
    paths, checks, issues = [], [], []
    results.append(dict(engine=engine, version=browser.version, size=[width,height], mode=mode,
                        checks=checks, issues=issues))
    page.on('request',lambda r: paths.append(urlsplit(r.url).path) if r.url.startswith(base)
            else issues.append(['unexpected origin',r.url]))
    page.on('requestfailed',lambda r: issues.append([r.url,r.failure]))
    page.on('response',lambda r: issues.append([r.url,r.status]) if r.status>=400 else None)
    page.on('pageerror',lambda e:issues.append(str(e)))
    page.on('console',lambda m:issues.append([m.type,m.text[:220]]) if m.type in ('warning','error') else None)

    def check(ok, label):
        if not ok:
            raise AssertionError([engine, width, mode, label, issues])
        checks.append(label)

    def until(expr):
        end = time.monotonic()+16
        while not page.evaluate(expr):
            if time.monotonic()>end:
                raise AssertionError([engine,width,expr,issues,page.evaluate('window.played')])
            page.wait_for_timeout(40)

    def hit(selector):
        item = page.locator(selector).first
        if selector.startswith(('.plate','.pin')):
            # Dispatch at the visible point. Automatic scroll-into-view can
            # move a sticky drawing away from the section under test.
            r = item.bounding_box()
            x,y = r['x']+r['width']/2,r['y']+r['height']/2
            if touch and '.landmark' in selector:
                y += r['height']/2+14
            page.touchscreen.tap(x,y) if touch else page.mouse.click(x,y)
        else:
            item.tap() if touch else item.click()

    def settled():
        page.wait_for_load_state('networkidle')

    def sound():
        return [p for p in paths if p.startswith('/assets/sound/')]

    def reading():
        return [p for p in paths if '/assets/pdf/' in p or p.endswith(('/book.js','/book.css','/pages.js'))]

    def bound():
        page.locator('#codex[open] .bound[aria-busy=false] .gathering [data-page="1"]').wait_for()
        check(page.locator('.gathering .page canvas').first.evaluate("""el=>{
            const c = document.createElement('canvas');
            c.width=250;c.height=320;
            const ctx=c.getContext('2d');
            ctx.drawImage(el,0,0,250,320);
            const data=ctx.getImageData(0,0,250,320).data;
            let dark=0;
            for(let i=0;i<data.length;i+=4) if (data[i]<180 && data[i+3]===255) dark++;
            return dark>100 && dark<75000;
        }"""),'PDF page pixels rendered')
        check(page.evaluate("""()=>{
            const v=document.querySelector('#codex');
            return v.scrollWidth<=v.clientWidth+1 && v.scrollHeight<=v.clientHeight+1 &&
              [...v.querySelectorAll('header a, header button, footer button,footer input')].every(b=>{
                const r=b.getBoundingClientRect();
                return !r.width || (r.left>=-1 && r.right<=innerWidth+1 && r.top>=-1 && r.bottom<=innerHeight+1)
              });
        }"""),'all book controls fit')
        check(page.locator('#codex .original').get_attribute('href')==pdf, 'original PDF retained')
        if reduced:
            check(not page.locator('.binding.opening').count(),'no automatic cover motion')
        else:
            page.locator('.front-board[hidden]').wait_for(state='attached')

    def close():
        if touch:
            hit('#codex .shut')
        else:
            page.keyboard.press('Escape')
        page.locator('#codex').wait_for(state='detached')

    page.goto(base+'city/')
    settled()
    check(not reading() and not sound(), 'no reader or audio on arrival')
    check(not page.evaluate('played'), 'silent until gesture')
    if reduced:
        hit('#enter')
    elif touch:
        hit('#alternative')
    else:
        page.keyboard.press('Space')
    page.locator('.plate[data-view=hill] .painting[aria-busy=false]').wait_for()
    until("location.hash==='#work' && !document.body.classList.contains('flying')")
    settled()
    if touch:
        check(not sound() and not page.evaluate('played'),'silent entrance')
        pref = page.evaluate("localStorage.getItem('meridian-sound')")
        check(pref == (None if reduced else 'no'),'silent choice and reduced motion are independent')
    else:
        until('played.length>=3')
        check(set(Path(p).name for p in sound())=={'rose.js','lute.js'},'only entrance cues and score on arrival')
        check(page.evaluate("played.every(c=>c[2]>2000)&&played.some(c=>c[1]>30)"),'decoded click and score')
    hit('.pin[href="#research"]')
    page.locator('.plate[data-view=library] .landmark.resting').wait_for()
    settled()
    check(not reading(), 'walking into the Library does not load a paper')
    volume = page.locator('#research .volume').first
    study = volume.get_attribute('data-study')
    pdf = volume.get_attribute('data-pdf')
    position = page.evaluate('scrollY')
    pending = []
    page.route('**/assets/pdf/core.js',lambda request:pending.append(request),times=1)
    hit('.plate .landmark')
    page.locator('#codex .binding:not(.bound) .tooling').wait_for()
    deadline = time.monotonic()+10
    while not pending and time.monotonic()<deadline:
        page.wait_for_timeout(25)
    check(len(pending)==1,'visible cover while page code is still loading')
    pending[0].continue_()
    bound()
    check(page.locator('.gathering .endpaper').count()==int(not touch),'spread or single page fits screen')
    if not touch:
        until("""document.querySelector('.gathering .frontispiece canvas')
            .getContext('2d').getImageData(540,350,1,1).data[3]>0""")
        check(paths.count('/assets/art/city-still.webp')==1,'one illustration shared by the title page and cover')
    check(study+'pages.js' in paths and pdf not in paths,'only one copy of the chosen PDF transferred')
    if touch:
        check(not sound() and not page.evaluate('played'),'book respects silent arrival')
        hit('#codex .sound')
        until("played.length>=2")
    else:
        until('played.filter(c=>c[1]===.99).length>=2')
    check(page.locator('#codex .sound').get_attribute('aria-pressed')=='true','book audio tracks the site')
    hit('#codex .sound')
    check(page.locator('.topbar .sound').get_attribute('aria-pressed')=='false','mute applies across the page')
    before = len(page.evaluate('played'))
    hit('#codex .gathering .page')
    page.locator('#codex .enlarged .binding[aria-busy=false]').wait_for()
    check(page.locator('#codex .scale').inner_text()=='146%','tap magnifies a page')
    for _ in range(2):
        hit('#codex .grow')
    page.locator('#codex .enlarged .binding[aria-busy=false]').wait_for()
    check(page.locator('#codex .scale').inner_text()=='300%' and page.locator('#codex .grow').is_disabled(),
          'enlargement is bounded')
    hit('#codex .scale')
    page.locator('#codex .reading-desk:not(.enlarged) .bound[aria-busy=false]').wait_for()
    close()
    until("document.activeElement.matches('.landmark')")
    check(abs(page.evaluate('scrollY')-position)<2,'the book closes to the same street position')
    check(len(page.evaluate('played'))==before,'no sound after muting')
    settled()
    paths.clear()
    page.goto(base+'research/')
    settled()
    check(not reading() and not sound(),'shelf keeps books closed')
    catalog = 'button.volume[data-study="'+study+'"]'
    # A title longer than the sample note must never push Close out of reach.
    if touch:
        page.locator(catalog).evaluate("b=>b.dataset.label='An illustrated study of the entire city clock'")
    hit(catalog)
    bound()
    check(not sound(), 'mute survived navigation')
    close()
    settled()
    paths.clear()
    page.evaluate("localStorage.setItem('meridian-sound','yes')")
    page.goto(base+study.lstrip('/')+'#book')
    bound()
    settled()
    check(not sound() and not page.evaluate('played'),'direct book links start silently')
    hit('#codex .plain')
    page.locator('#codex').wait_for(state='detached')
    until("!location.hash && scrollY<2")
    check(True, 'Study closes a deep-linked book')
    check(not issues,'no failed requests, exceptions or console warnings')
    page.close()
    print(engine,width,mode,len(checks),'checks',issues,flush=True)


try:
    with sync_playwright() as p:
        for name in ['chromium','webkit']:
            if args.engine not in ('both',name):
                continue
            with getattr(p,name).launch() as browser:
                for w,h,mode in [(1440,900,'default'),(390,844,'default'),(320,568,'reduced')]:
                    exercise(browser,name,w,h,mode)
finally:
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps(results,indent=2)+'\n')
