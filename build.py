"""Static renderer. Both local builds and the VPS use the standard library.

On the server, install this module and src/plates.py separately as trusted
code. The downloaded checkout supplies inert data, never Python imports.
"""
from html import escape
from pathlib import Path
import argparse
import json
import re
import shutil
import struct
import tempfile

from src import plates

ROOT = Path(__file__).resolve().parent
REPO = 'HenryDeGrasse/henry-website'
BRANCH = 'portfolio'
NAME = re.compile(r'[a-zA-Z0-9][a-zA-Z0-9_-]{0,75}(?:\.[a-zA-Z0-9]{1,8})?')
SLUG = re.compile(r'[a-z][a-z0-9-]{0,47}')
GITHUB = re.compile(r'https://github\.com/HenryDeGrasse/[A-Za-z0-9_-]+(?:/[A-Za-z0-9_./-]+)?')
LINK_ICON = '<svg class="arr" aria-hidden="true"><use href="#out"/></svg>'


def require(ok, message):
    if not ok:
        raise ValueError(message)


def checked_name(name):
    require(isinstance(name, str) and NAME.fullmatch(name), 'invalid file name')
    return name


def link(url):
    require(GITHUB.fullmatch(url) and '..' not in url, 'invalid project URL')
    return escape(url, quote=True)


def visible(item):
    require(item.get('visibility') in ('public', 'private'), 'explicit visibility required')
    return item['visibility'] == 'public'


def fill(template, replacements):
    return re.sub(r'%%([A-Z_]+)%%', lambda m: replacements[m[1]], template)


def place(base, relative, out, allowed):
    parts = relative.split('/')
    path = base
    for part in parts:
        path = path / checked_name(part)
        require(not path.is_symlink(), 'symlinks are not allowed')
    require(path.is_file() and 0 < path.stat().st_size <= 32000000, f'missing or oversized {relative}')
    require(path.suffix in allowed, 'unexpected file type')
    with path.open('rb') as f:
        head = f.read(32)
        if path.suffix == '.pdf':
            require(head.startswith(b'%PDF-') and path.stat().st_size > 512, 'bad PDF')
            f.seek(max(0, path.stat().st_size-1024))
            require(b'%%EOF' in f.read(), 'incomplete PDF')
        elif path.suffix == '.png':
            require(head.startswith(b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR'), 'bad PNG')
            f.seek(-12, 2)
            require(f.read()[4:8] == b'IEND', 'incomplete PNG')
        elif path.suffix == '.woff2':
            require(head.startswith(b'wOF2'), 'bad font')
    target = out / relative
    require(not target.exists(), f'duplicate output {relative}')
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(path, target)
    return head


def entry(title, summary, href, action, kind=''):
    category = f'<p class="eyebrow">{escape(kind)}</p>' if kind else ''
    return (f'<a class="entry" href="{href}"><div>{category}<h3>{escape(title)}</h3></div>'
            f'<p class="brief">{escape(summary)}</p><span class="row-action">{action}</span></a>')


def paper(item, source, out, template):
    slug = item['id']
    require(SLUG.fullmatch(slug), 'bad study id')
    base = 'research/' + slug + '/'
    require(not (out / base).exists(), 'duplicate study')
    links, figures = [], []
    if item.get('pdf'):
        filename = checked_name(item['pdf'])
        place(source, base + filename, out, {'.pdf'})
        links.append(f'<a href="{filename}">Open PDF <span aria-hidden="true">↗</span></a>')
    if item.get('source'):
        links.append(f'<a href="{link(item["source"])}">Source on GitHub <span aria-hidden="true">↗</span></a>')
    require(item.get('pdf') or item.get('figures'), 'a study needs a PDF or a figure')
    for i, fig in enumerate(item.get('figures', []), 1):
        name = checked_name(fig['file'])
        header = place(source, base + name, out, {'.png'})
        w,h = struct.unpack('>II', header[16:24])
        require(w*h <= 32000000 and min(w,h) > 0, 'invalid figure dimensions')
        figures.append(f'<figure id="figure-{i}"><a href="{name}">'
                       f'<img src="{name}" width="{w}" height="{h}" loading="lazy" decoding="async" alt="{escape(fig["alt"])}"></a>'
                       f'<figcaption><span>Fig. {i:02}</span> {escape(fig["caption"])}</figcaption></figure>')
    body = ''.join(f'<p>{escape(p)}</p>' for p in item['body'])
    html = fill(template, dict(TITLE=escape(item['title']), KIND=escape(item['kind']),
        SUMMARY=escape(item['summary']), LINKS=''.join(links), BODY=f'<div class="prose">{body}</div>',
        FIGURES='\n'.join(figures)))
    (out / base / 'index.html').write_text(html)
    return entry(item['title'],item['summary'],'/'+base,'Read <span aria-hidden="true">→</span>',item['kind'])


def render(root, out, *, review=None):
    """Build into an empty directory. review is supplied by the local preview only."""
    require(not out.exists() or not any(out.iterdir()), 'destination must be empty')
    manifest = json.loads((root/'manifest.json').read_text())
    site = manifest['site']
    require(manifest['version']==1 and visible(site) and site['repo']==REPO and site['branch']==BRANCH,
            'only the designated public source may be served')
    static = root/'public'
    for name in site['files']:
        require(name.startswith('assets/') or name=='robots.txt', 'invalid site asset')
        place(static, name, out, {'.css','.txt','.woff2','.svg'})
    src = root / 'src'
    def read(filename):
        return (src / filename).read_text()
    game = visible(manifest['game'])
    if game:
        require('index.html' in manifest['game']['files'], 'missing game page')
        for name in manifest['game']['files']:
            place(static, 'play/' + name, out, {'.html','.css','.js','.png','.wasm','.bin','.svg'})
    studies = [(p, static) for p in manifest['papers'] if visible(p)]
    projects = [p for p in manifest['projects'] if visible(p)]
    if review is not None:
        studies = review['papers'] + studies
        projects = review['projects'] + projects
    study_template = read('study.html')
    notes = [paper(p, base, out, study_template) for p,base in studies]
    landing = read('page.html')
    if notes:
        (out/'research/index.html').write_text(fill(read('research.html'),dict(STUDIES='\n'.join(notes))))
    else:
        landing = re.sub(r'<section id="research".*?</section>', '', landing, flags=re.S)
        landing = landing.replace('<a href="#research" data-skip>Research</a>', '')
    more = []
    for p in projects:
        if review is not None and not p.get('source'):
            more.append(f'<div class="entry"><h3>{escape(p["title"])}</h3><p class="brief">{escape(p["summary"])}</p><span class="eyebrow">Local only</span></div>')
        else:
            more.append(entry(p['title'],p['summary'],link(p['source']),'GitHub ' + LINK_ICON))
    if not more:
        landing = re.sub(r'<section class="content list builds".*?</section>', '', landing, flags=re.S)
    support = ('<a class="action" href="/research/supportops/">Read the study <span aria-hidden="true">→</span></a>'
               if any(p['id']=='supportops' for p,_ in studies) else '')
    scene = json.loads(read('score.json'))
    scene['figure']['map'] = read('plate.map.txt')
    scene['lattice'] = json.loads(read('lattice.json'))
    scene['colors']['bg'] = '#151515'
    script = read('engine.js').replace('/*SCORE*/',json.dumps(scene,separators=(',',':'))).replace('/*ORBIT*/',read('orbit.js'))
    (out/'assets/galaxy.js').write_text(script+'\n'+read('interaction.js'))
    (out/'assets/style.css').write_text(read('style.css'))
    compiler = visible(manifest['compiler'])
    pr = manifest['compiler'].get('url','')
    if compiler:
        require(re.fullmatch(r'https://github\.com/bendlang/bend/pull/[0-9]+', pr),'invalid PR')
    parts = {}
    for name, enabled in [('game',game),('bend',compiler),('supportops',bool(support))]:
        for kind in ('card','note'):
            key = name.upper() + '_' + kind.upper()
            parts[key] = fill(read(f'{name}-{kind}.html'), dict(
                DICE=plates.dice(), ENVELOPE=plates.envelope(), CHIP=plates.chip(),
                SUPPORT_LINK=support, PULL_REQUEST=pr)) if enabled else ''
    if not (game or compiler or support):
        landing = re.sub(r'<section class="content list builds".*?</section>', '', landing, flags=re.S)
        fallback = '%%PROJECTS%%' if more else '<a class="action" href="#about">About Henry ↓</a>'
        landing = re.sub(r'<div class="projects">.*?</div>', '<div>'+fallback+'</div>', landing, flags=re.S)
    html = fill(landing, dict(FALLBACK=plates.fallback(scene), **parts,
        STUDIES='\n'.join(notes), PROJECTS='\n'.join(more)))
    if not game or not compiler or not support:
        html = html.replace('Explore agent evaluations, compiler work and a playable backgammon board.',
                            'Selected work in AI evaluation and systems engineering.')
    (out/'index.html').write_text(html)
    if review is not None:
        for page in out.rglob('*.html'):
            source = page.read_text()
            banner = '<div class="preview-status">Local review · Contains unpublished work</div>'
            page.write_text(source.replace('</body>',banner+'</body>').replace('<body>', '<body class="review-mode">'))
    return out


def main():
    parser=argparse.ArgumentParser(description='Render a public-only build in dist/')
    parser.parse_args()
    out=ROOT/'dist'
    require(not out.is_symlink(), 'refusing symlink destination')
    with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
        fresh=render(ROOT,Path(tmp)/'site')
        if out.exists():
            require((out/'index.html').is_file(), 'dist/ is not a prior build')
            shutil.rmtree(out)
        fresh.rename(out)
    print('Built', out)

if __name__=='__main__':
    main()
