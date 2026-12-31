"""Exercise the reading paths on a built site with Chromium and WebKit."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('url')
parser.add_argument('--output', type=Path, default=Path('.review/pages.json'))
args = parser.parse_args()
base = args.url.rstrip('/') + '/'
results = []
allowed = {'/', '/assets/star.svg', '/assets/fonts.css', '/assets/hill.webp', '/assets/pages.css',
           '/assets/home.js', '/assets/fonts/instrument-serif-latin-400-normal.woff2'}


def browse(browser, engine, width, height, mode):
    js = mode != 'no-js'
    mobile = width < 800
    pg = browser.new_page(viewport={'width':width, 'height':height}, is_mobile=mobile,
        has_touch=mobile, device_scale_factor=2 if mobile else 1, java_script_enabled=js,
        reduced_motion='reduce' if mode == 'reduced' else 'no-preference')
    pg.set_default_timeout(14000)
    report = dict(engine=engine, version=browser.version, width=width, height=height, mode=mode,
                  checks=[], issues=[], requests=[])
    results.append(report)
    issues = report['issues']
    resources = []

    def check(ok, label):
        if not ok:
            raise AssertionError(f'{engine} {width} {mode}: {label}')
        report['checks'].append(label)

    def request(req):
        if not req.url.startswith(base):
            issues.append('Unexpected origin')
        resources.append(urlsplit(req.url).path)

    def settled():
        pg.wait_for_load_state('load')
        pg.evaluate('document.fonts.ready')
        pg.evaluate("Promise.all(Array.from(document.images,i=>{i.loading='eager';return i.decode()}))")
        pg.wait_for_timeout(140)

    def view(label):
        settled()
        check(pg.evaluate('document.documentElement.scrollWidth <= innerWidth') and
              pg.locator('h1:visible').count() == 1, label)

    def activate(selector):
        item = pg.locator(selector).first
        if mobile:
            item.tap()
        else:
            item.focus()
            item.press('Enter')

    pg.on('pageerror',lambda e:issues.append(str(e)))
    pg.on('request',request)
    pg.on('response',lambda r:issues.append([r.status, r.url]) if r.status>=400 else None)
    pg.on('requestfailed',lambda r:issues.append([r.failure, r.url]))
    pg.on('console',lambda m:issues.append([m.type, m.text[:120]]) if m.type in ('warning','error') else None)
    if js:
        pg.add_init_script("window.print=()=>{window.printRequested=true}")
    pg.goto(base)
    view('plain home fits the screen')
    check(pg.locator('h1').inner_text()=='Henry deGrasse' and pg.locator('a.hill').is_visible(),
          'name and city entrance are visible')
    check(pg.locator('link[rel=alternate]').get_attribute('href')=='/feed.xml','RSS advertised')
    check(pg.locator('main .entry h3 a').count()>0 and pg.locator('main .notes a').count()>0,
          'research and writing visible immediately')
    check(pg.locator('main a[href="/play/"]').count()==1,'board linked directly')
    check(not pg.locator('canvas,iframe,audio').count(),'no heavy widgets')
    report['requests'] = list(dict.fromkeys(resources))
    check(set(resources)<=allowed and resources.count('/assets/hill.webp')==1,'lightweight cold visit')
    check(not pg.evaluate("window.scrollY"),'front page starts at top')
    if mode=='reduced':
        check(pg.evaluate("document.getAnimations().length===0"),'no miniature animation under reduced motion')
    if js:
        check(pg.evaluate("document.documentElement.classList.contains('evening') === "
                          "(new Date().getHours()>=18||new Date().getHours()<6)"),'local time sets lanterns')
    if not mobile:
        activate('.jump')
        check(pg.url.endswith('/#main'),'keyboard skip link')
    if width in (1440,390):
        study=pg.locator('main .entry h3 a').first.get_attribute('href')
        activate('main .entry .more a[href$="#cite"]')
        pg.wait_for_url(base+study[1:]+'#cite')
        view('direct study citation fits')
        check(pg.locator('#cite pre').inner_text().startswith('@misc{') and
              pg.locator('#cite a[download]').get_attribute('href')=='cite.bib','usable BibTeX')
        check(not any(x.startswith(('/assets/art/', '/assets/pdf/','/assets/sound/')) for x in resources),
              'reading never preloads the city, PDF engine or score')
        activate('.signature')
        pg.wait_for_url(base)
        settled()
        if pg.locator('.entry .read-bound').count():
            activate('.entry .read-bound')
            pg.wait_for_url('**/#book')
            if js:
                pg.locator('#codex .bound[aria-busy=false]').wait_for(timeout=22000)
                check(not any(x.startswith('/assets/sound/') for x in resources),'direct book is silent')
                pg.keyboard.press('Escape')
                pg.locator('#codex').wait_for(state='detached')
            check(pg.locator('#book a[href$=".pdf"]').is_visible(),'PDF remains a direct link')
            settled()
    activate('nav[aria-label=Primary] a[href="/writing/"]')
    pg.wait_for_url(base+'writing/')
    view('writing archive fits')
    if pg.locator('.notes a[href^="/writing/"]').count():
        activate('.notes a[href^="/writing/"]')
        pg.wait_for_url('**/writing/*/')
        view('permanent article fits')
        check(pg.locator('article p').count()>0,'read full article')
    activate('nav[aria-label=Primary] a[href="/about/"]')
    pg.wait_for_url(base+'about/')
    view('professional history fits')
    check(pg.locator('.jobs dt').count()==3,'experience available')
    if js:
        activate('#print-cv')
        check(pg.evaluate('window.printRequested'),'print action')
    pg.emulate_media(media='print')
    check(pg.locator('.print-name').is_visible() and not pg.locator('.endnote').is_visible(),
          'print view includes name without navigation')
    pg.emulate_media(media='screen')
    activate('.signature')
    pg.wait_for_url(base)
    settled()
    if width in (1440,390):
        activate('.hill')
        pg.wait_for_url(base+'city/')
        pg.locator('#enter').wait_for()
        check(pg.locator('.topbar .brand').get_attribute('href')=='/','can leave the city')
        activate('.topbar .brand')
        pg.wait_for_url(base)
        settled()
        check(pg.locator('.front').count()==1,'city returns to homepage')
        if js:
            for frag in ('home','research'):
                pg.goto(base+'#'+frag,wait_until='commit')
                pg.wait_for_url(base+'city/#'+frag)
                if frag=='research':
                    pg.locator('.plate[data-view=library] .painting[aria-busy=false]').wait_for()
                pg.wait_for_load_state('networkidle')
                check(pg.url==base+'city/#'+frag,'preserved original '+frag+' bookmark')
    check(not issues, 'no request or console issues')
    pg.close()
    print(engine, width, mode, len(report['checks']), 'checks', issues, flush=True)


try:
    with sync_playwright() as pw:
        for name in ('chromium','webkit'):
            with getattr(pw,name).launch() as browser:
                for spec in ((1440,900,'default'),(390,844,'default'),(320,568,'reduced'),
                             (768,1024,'default'),(667,375,'default'),(390,844,'no-js'),(1440,900,'no-js')):
                    browse(browser,name,*spec)
finally:
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps(results,indent=2)+'\n')
