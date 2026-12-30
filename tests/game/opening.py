"""Test the 3–1 exercise, canvas hit targets, camera and game recovery."""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from browser import ROOT, SEED, serve, observe

# Find the painted stars, independent of the positions of their DOM buttons.
# A hidden checker layer or camera offset should fail even if the rules pass.
STARS = """() => {
    const cv = document.getElementById('drawing');
    const {width:w, height:h} = cv;
    const {left,top,width,height} = cv.getBoundingClientRect();
    const rgba = cv.getContext('2d').getImageData(0,0,w,h).data;
    const seen = {};
    for (let i=0; i<rgba.length; i+=4) {
        if (rgba[i] > 6 || rgba[i+1]<89 || rgba[i+1]>105 ||
            rgba[i+2]<72 || rgba[i+2]>87 || rgba[i+3]<240) continue;
        const x = left+((i/4)%w+.5)*width/w;
        const y = top+(Math.floor(i/(4*w))+.5)*height/h;
        const point = document.elementFromPoint(x,y)?.dataset.point;
        const data = seen[point] ||= {x:0,y:0,count:0};
        data.x+=x; data.y+=y; data.count++;
    }
    return Object.fromEntries(Object.entries(seen).map(
      ([p,v])=>[p,[v.x/v.count,v.y/v.count,v.count]]));
}"""
GEOMETRY = """() => {
    const rect = sel=>document.querySelector(sel).getBoundingClientRect();
    return [rect('#gameboard').top, rect('#gameboard').bottom, rect('.play-row').top,
        rect('#tools').bottom, document.documentElement.scrollWidth-innerWidth, window.scrollY];
}"""

def wait_for_fonts(page):
    # WebKit can dispatch a second hard reload before the first dialog paints.
    # Give layout a frame to discover its fonts, then await the actual loads.
    page.evaluate("""async () => {
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        await document.fonts.ready;
    }""")

def check(browser,engine,url,size,out):
    w,h=size
    touch=w<800
    context=browser.new_context(viewport={'width':w,'height':h},is_mobile=touch,has_touch=touch,
        reduced_motion='reduce' if touch else 'no-preference')
    context.add_init_script(SEED)
    page=context.new_page()
    issues=observe(page,url)
    page.goto(url+'#opening')
    wait_for_fonts(page)
    def act(selector):
        button=page.locator(selector)
        if touch: button.tap()
        else: button.press('Enter')
    def snap(name):
        if not out: return
        out.mkdir(exist_ok=True,parents=True)
        page.screenshot(path=out/f'{engine}-{w}-{name}.png',full_page=True)
    def play(*points):
        for point in points: act(f'#steps button[value="{point}"]')
    def pick_star(point,expected=None):
        stars=page.evaluate(STARS)
        if expected:
            assert set(map(int,stars))==set(expected), (engine,w,stars,expected)
        x,y,pixels=stars[str(point)]
        assert pixels>5, stars
        if touch: page.touchscreen.tap(x,y)
        else: page.mouse.click(x,y)
    initial=page.evaluate(GEOMETRY)
    def stable():
        metrics=page.evaluate(GEOMETRY)
        assert metrics[3]<=h+1 and metrics[-2:]==[0,0],(engine,w,metrics)
        assert all(abs(a-b)<1 for a,b in zip(initial,metrics)),(engine,w,initial,metrics)
    def success():
        expect(page.locator('#status')).to_have_text('You made point 5!')
        expect(page.locator('[data-point="5"]')).to_have_attribute('aria-label','Point 5, 2 ivory')
        expect(page.locator('#human .pips')).to_have_text('163 pips')
        expect(page.locator('#computer .pips')).to_have_text('167 pips')
        stable()
    try:
        base,other=('#flat','#angle') if touch else ('#angle','#flat')
        expect(page.locator(base)).to_have_attribute('aria-pressed','true')
        expect(page.locator('#status')).to_have_text('Ivory to move')
        expect(page.locator('#tag')).to_have_text('Opening challenge')
        stable()
        snap('challenge')
        pick_star(8,[24,13,8,6])
        expect(page.locator('#status')).to_have_text('From point 8')
        act(other)
        if not touch: page.wait_for_timeout(330)
        expect(page.locator(other)).to_have_attribute('aria-pressed','true')
        expect(page.locator('#status')).to_have_text('From point 8')
        stable()
        snap('camera')
        pick_star(5,[5,7])
        expect(page.locator('#human .pips')).to_have_text('164 pips')
        stable()
        if not touch: page.wait_for_timeout(290)
        pick_star(6)
        pick_star(5,[5])
        success()
        if not touch: page.wait_for_timeout(290)
        snap('solved')
        act('#undo')
        expect(page.locator('#human .pips')).to_have_text('164 pips')
        act('#reset')
        play(24,23,13,10)
        expect(page.locator('#status')).to_have_text('A different line')
        expect(page.locator('#message')).to_contain_text('either order')
        stable()
        act('#primary')
        play(6,5,8,5)
        success()
        act('#primary')
        expect(page.locator('#status')).to_have_text('Opening roll')
        assert page.url==url
        act('#primary')
        expect(page.locator('#status')).to_have_text('You go first')
        play(24,18)
        act('[data-point="18"]')
        expect(page.locator('#status')).to_have_text('From point 18')
        act('#switch')
        expect(page.locator('#tag')).to_have_text('Opening challenge')
        assert page.url==url+'#opening'
        stable()
        page.go_back()
        expect(page.locator('#status')).to_have_text('From point 18')
        page.reload()
        wait_for_fonts(page)
        expect(page.locator(other)).to_have_attribute('aria-pressed','true')
        expect(page.locator('#status')).to_have_text('From point 18')
        expect(page.locator('#human .pips')).to_have_text('161 pips')
        page.keyboard.press('Escape')
        act('#switch')
        play(8,5,6,5)
        success()
        expect(page.locator('#primary span')).to_have_text('Resume your game')
        act('#primary')
        act('#undo')
        expect(page.locator('#human .pips')).to_have_text('167 pips')
        for _ in range(2):
            act('#moves')
            wait_for_fonts(page)
            act('#choices button:first-child')
        page.locator('#primary').click()
        page.reload()
        wait_for_fonts(page)
        expect(page.locator('#status')).to_have_text('Your roll')
        expect(page.locator('#tag')).to_have_text('Browser opponent')
        snap('resumed')
        act('#reset')
        wait_for_fonts(page)
        act('#restart button[value="reset"]')
        page.reload()
        wait_for_fonts(page)
        expect(page.locator('#status')).to_have_text('Opening roll')
        assert not issues,issues
        print(engine,w,'both orders, alternate line, projected taps, camera, undo, reload OK',flush=True)
    finally:
        if issues: print(json.dumps(issues),flush=True)
        context.close()

def private_session(browser,url):
    context=browser.new_context(reduced_motion='reduce')
    context.add_init_script(SEED)
    context.add_init_script("Object.defineProperty(window, 'sessionStorage', {get(){throw new Error('No storage')}})")
    page=context.new_page()
    issues=observe(page,url)
    page.goto(url)
    wait_for_fonts(page)
    page.locator('#primary').click()
    page.locator('#switch').click()
    page.locator('#switch').click()
    expect(page.locator('#status')).to_have_text('You go first')
    assert not issues,issues
    context.close()

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url',help='Optional full /play/ URL')
    parser.add_argument('--out',type=Path,help='Optional screenshot directory outside public/.')
    args=parser.parse_args()
    if args.out and args.out.resolve().is_relative_to((ROOT/'public').resolve()):
        parser.error('Choose an output directory outside public/.')
    with serve(args.url) as url,sync_playwright() as pw:
        for engine in ('chromium','webkit'):
            with getattr(pw,engine).launch() as browser:
                for size in ((1440,900),(390,844),(375,667),(320,568)):
                    check(browser,engine,url,size,args.out)
                private_session(browser,url)
                print(engine,'storage disabled OK',flush=True)

if __name__=='__main__': main()
