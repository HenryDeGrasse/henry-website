"""Run local or deployed game UI checks with Playwright, without network dependencies."""
import argparse
import contextlib
import re
import functools
import json
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[2]
SEED = """
let seed = 879435;
const first = [.91,.38,.02,.18,.81,.76];
Math.random = () => first.length ? first.shift() : ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
"""
class Static(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass

@contextlib.contextmanager
def serve(url):
    if url:
        yield url.rstrip('/') + '/'
        return
    with ThreadingHTTPServer(('127.0.0.1',0), functools.partial(Static,directory=str(ROOT/'public'))) as server:
        thread=threading.Thread(target=server.serve_forever,daemon=True)
        thread.start()
        try: yield f'http://127.0.0.1:{server.server_port}/play/'
        finally: server.shutdown();thread.join()

def observe(page,url):
    issues=[]
    page.on('pageerror', lambda e: issues.append(f'page error {e}'))
    page.on('console',lambda m: issues.append(f'console {m.text}') if m.type=='error' else None)
    page.on('requestfailed',lambda r: issues.append(f'failed request {r.url}'))
    page.on('response',lambda r: issues.append(f'{r.status} {r.url}') if r.status>=400 else None)
    page.on('request', lambda r: issues.append(f'external request {r.url}') if urlsplit(r.url).netloc != urlsplit(url).netloc else None)
    page.set_default_timeout(7000)
    return issues

def visit(browser, engine, size, url, out, *, active=True, capture=False):
    width,height=size
    handheld=width <= 880
    ctx=browser.new_context(viewport={'width':width,'height':height},has_touch=handheld,
        is_mobile=handheld, reduced_motion='reduce' if handheld else 'no-preference', java_script_enabled=active)
    ctx.add_init_script(SEED)
    page=ctx.new_page()
    issues=observe(page,url)
    page.goto(url,wait_until='load')
    page.evaluate("document.fonts.ready")
    def snap(label):
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), (engine,size,label,'overflow')
        if out:
            out.mkdir(exist_ok=True,parents=True)
            page.screenshot(path=str(out/f'{engine}-{width}-{label}.png'), full_page=True)
    try:
        if not active:
            expect(page.locator('noscript a')).to_be_visible()
            snap('static')
            return
        assert page.evaluate('new Set(Array.from(document.querySelectorAll("[id]"), e => e.id)).size === document.querySelectorAll("[id]").length')
        expect(page.locator('#status')).to_have_text('Opening roll')
        expect(page.locator('.point')).to_have_count(24)
        expect(page.locator('#drawing')).to_be_visible()
        expect(page.locator('[data-point="24"]')).to_have_attribute('aria-label', 'Point 24, 2 ivory')
        expect(page.locator('#human .pips')).to_have_text('167 pips')
        expect(page.locator('#computer .pips')).to_have_text('167 pips')
        expect(page.locator('header .home')).to_have_attribute('href','/city/#garden')
        assert page.evaluate("document.getElementById('primary').getBoundingClientRect().bottom <= innerHeight + 1"), size
        snap('start')
        page.locator('#help').click()
        expect(page.locator('#guide')).to_be_visible()
        page.keyboard.press('Escape')
        if handheld: page.locator('#primary').tap()
        else: page.locator('#primary').press('Space')
        expect(page.locator('#status')).to_have_text('You go first')
        snap('playing')
        if capture: return
        source=page.locator('[data-point="24"]')
        destination=page.locator('[data-point="18"]')
        if handheld:
            source.tap()
            expect(destination).to_have_class(re.compile('target'))
            snap('selected')
            destination.tap()
        else:
            source.press('Enter')
            expect(destination).to_have_class(re.compile('target'))
            snap('selected')
            destination.press('Enter')
        expect(page.locator('#human .pips')).to_have_text('161 pips')
        page.keyboard.press('u')
        expect(page.locator('#human .pips')).to_have_text('167 pips')
        if not handheld:
            source.drag_to(destination)
            expect(page.locator('#human .pips')).to_have_text('161 pips')
            page.locator('#undo').click()
        page.keyboard.press('m')
        expect(page.locator('#options')).to_be_visible()
        page.locator('#choices button').first.click()
        page.locator('#moves').click()
        page.locator('#choices button').first.click()
        expect(page.locator('#primary')).to_have_text('End turnSpace')
        snap('confirm')
        page.locator('#primary').click()
        expect(page.locator('#status')).to_have_text('Your roll')
        expect(page.locator('#computer .pips')).to_have_text('164 pips')
        snap('reply')
        page.locator('#reset').click()
        page.locator('#restart button[value=cancel]').click()
        expect(page.locator('#status')).to_have_text('Your roll')
        page.locator('#reset').click()
        page.locator('#restart button[value=reset]').click()
        expect(page.locator('#human .pips')).to_have_text('167 pips')
        expect(page.locator('#status')).to_have_text('Opening roll')
        expect(page.locator('#error')).to_have_count(0)
    finally:
        print(json.dumps({'engine':engine,'size':size,'js':active,'errors':issues}),flush=True)
        ctx.close()
        assert not issues, issues

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url',help='Optional full /play/ URL. Defaults to a loopback static server.')
    parser.add_argument('--out',type=Path,help='Optional local screenshot destination outside public/.')
    parser.add_argument('--engine',choices=['chromium','webkit','both'],default='both')
    parser.add_argument('--capture-only',action='store_true')
    args=parser.parse_args()
    if args.out and args.out.resolve().is_relative_to((ROOT/'public').resolve()):
        parser.error('Choose an output directory outside public/.')
    with serve(args.url) as url, sync_playwright() as pw:
        for engine in (['chromium','webkit'] if args.engine=='both' else [args.engine]):
            with getattr(pw,engine).launch() as browser:
                for size in [(1440,900),(1024,720),(844,390),(568,320),(390,844),(375,667),(320,568)]:
                    visit(browser,engine,size,url,args.out,capture=args.capture_only)
                visit(browser,engine,(390,844),url,args.out,active=False)

if __name__=='__main__': main()
