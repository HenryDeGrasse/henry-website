"""Static renderer. Both local builds and the VPS use the standard library.

On the server, install this module and src/plates.py separately as trusted
code. The downloaded checkout supplies inert data, never Python imports.
"""
from html import escape
from datetime import date, datetime, time, timezone
from email.utils import format_datetime
from xml.etree import ElementTree as ET
from pathlib import Path
import argparse
from base64 import b64encode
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
        elif path.suffix == '.webp':
            require(head[:4] == b'RIFF' and head[8:12] == b'WEBP'
                    and head[12:16] in (b'VP8 ', b'VP8L', b'VP8X')
                    and int.from_bytes(head[4:8], 'little') + 8 == path.stat().st_size,
                    'invalid WebP illustration')
        elif path.suffix == '.woff2':
            require(head.startswith(b'wOF2'), 'bad font')
    target = out / relative
    require(not target.exists(), f'duplicate output {relative}')
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(path, target)
    return head


def volume(item):
    """The enhanced reader always has a normal adjacent PDF link."""
    if not item.get('pdf'):
        return ''
    label = escape(item.get('short_title', item['title']), quote=True)
    path = study_link(item)
    pdf = checked_name(item['pdf'])
    title = escape(item['title'], quote=True)
    return (f'<button class="volume" type="button" aria-haspopup="dialog" hidden '
            f'aria-label="Open book · {label}" data-study="{path}" data-pdf="{path}{pdf}" '
            f'data-title="{title}" data-label="{label}">'
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" '
            'stroke-linejoin="round" aria-hidden="true"><path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14"/></svg>'
            'Open book</button>')


def book_chunks(document):
    """An inert, same-origin byte string for the on-demand PDF reader.
    Only a PDF already copied by the public allowlist (or local preview)
    can be encoded. The regular PDF remains independently linkable.
    """
    # The publishing service has a small memory limit. Encode complete
    # triples so only the last block can have base64 padding.
    yield b'export default "'
    with document.open('rb') as f:
        for part in iter(lambda: f.read(3 * 65536), b''):
            yield b64encode(part)
    yield b'";\n'


def grouped(studies):
    """Preserve first appearance of each collection. Never infer missing volumes."""
    catalog = {}
    ids = set()
    anchors = set()
    for item, source in studies:
        slug = item['id']
        require(SLUG.fullmatch(slug) and slug not in ids, 'duplicate or invalid study id')
        ids.add(slug)
        for key, limit in [('short_title', 45), ('teaser', 78), ('collection', 100)]:
            if key in item:
                value = item[key]
                require(isinstance(value, str) and 0 < len(value) <= limit and value.strip() == value,
                        f'invalid {key}')
        name = item.get('collection')
        seq = item.get('sequence')
        require((not name and seq is None) or (name and type(seq) is int and seq > 0),
                'a collection needs a positive sequence number')
        if name not in catalog and name:
            anchor = series_anchor(name)
            require(anchor not in anchors, 'ambiguous collection link')
            anchors.add(anchor)
        catalog.setdefault(name, []).append((item, source))
    for name, group in catalog.items():
        if name:
            require(len({p['sequence'] for p, _ in group}) == len(group), 'duplicate sequence number')
            group.sort(key=lambda pair: pair[0]['sequence'])
    return catalog


def series_anchor(name):
    return 'series-' + re.sub('[^a-z0-9]+', '-', name.lower()).strip('-')


def study_link(p):
    return '/research/' + p['id'] + '/'


SITE = 'https://henrydegrasse.xyz'
PUBLIC_RSS = SITE + '/feed.xml'
ET.register_namespace('atom','http://www.w3.org/2005/Atom')
LW = r'https://www\.lesswrong\.com/'
FORMATS = {
    'profile': LW + r'users/[a-zA-Z0-9_-]+/?',
    'post': LW + r'posts/[a-zA-Z0-9_-]+(?:/[a-zA-Z0-9_-]+)?/?',
}


def discussion(url, kind):
    require(isinstance(url, str) and re.fullmatch(FORMATS[kind], url), 'invalid LessWrong link')
    return url


def date_of(item):
    value = item.get('date')
    if value is None:
        return None
    require(isinstance(value, str) and re.fullmatch('[0-9]{4}-[0-9]{2}-[0-9]{2}', value),
            'expected an ISO publication date')
    return date.fromisoformat(value)


def stamp(item):
    value = date_of(item)
    if not value:
        return ''
    label = f'{value:%b} {value.day}, {value.year}'
    return f'<time datetime="{value.isoformat()}">{label}</time>'


def writing_items(manifest):
    """Never publish a note tied to a withdrawn project or paper."""
    dependencies = {k: visible(manifest[k]) for k in ('compiler', 'game')}
    dependencies.update({'study/'+p['id']: True for p in manifest['papers'] if visible(p)})
    seen, items = set(), []
    for note in manifest.get('writing', []):
        if not visible(note) or ('requires' in note and not dependencies.get(note['requires'])):
            continue
        slug = note['id']
        require(SLUG.fullmatch(slug) and slug not in seen, 'duplicate or invalid note id')
        seen.add(slug)
        require(date_of(note) and note['title'].strip() and note['summary'].strip(), 'incomplete note')
        if 'external' in note:
            discussion(note['external'], 'post')
        items.append(note)
    return sorted(items, key=date_of, reverse=True)


def note_link(item):
    return item.get('external', '/writing/'+item['id']+'/')


def newsfeed(out, papers, notes):
    """RSS contains only public metadata. An unissued draft never gains a live URL."""
    root = ET.Element('rss', version='2.0')
    channel = ET.SubElement(root, 'channel')
    ET.SubElement(channel, 'title').text = 'Henry deGrasse'
    ET.SubElement(channel, 'link').text = SITE + '/'
    ET.SubElement(channel, 'description').text = 'Research and writing on AI evaluation and software engineering.'
    ET.SubElement(channel, 'language').text = 'en'
    ET.SubElement(channel, '{http://www.w3.org/2005/Atom}link', href=PUBLIC_RSS,
                  rel='self', type='application/rss+xml')
    entries = [(p, study_link(p), 'Research') for p in papers]
    entries += [(n, note_link(n), 'Writing') for n in notes]
    # The collection order on the site is editorial. Use issue dates in the feed.
    for item, path, category in sorted(entries, key=lambda pair: date_of(pair[0]) or date.min, reverse=True):
        url = SITE + path if path.startswith('/') else path
        record = ET.SubElement(channel, 'item')
        ET.SubElement(record, 'title').text = item['title']
        ET.SubElement(record, 'link').text = url
        ET.SubElement(record, 'guid', isPermaLink='true').text = url
        ET.SubElement(record, 'description').text = escape(item['summary'])
        ET.SubElement(record, 'category').text = category
        when = date_of(item)
        if when:
            ET.SubElement(record, 'pubDate').text = format_datetime(
                datetime.combine(when, time.min, timezone.utc), usegmt=True)
    ET.indent(root)
    ET.ElementTree(root).write(out/'feed.xml', encoding='utf-8', xml_declaration=True)


def bibtex(item):
    # These are author's notes. A venue or DOI is never inferred.
    title = re.sub(r'([#%$&_{}])', r'\\\1', item['title'])
    require('\n' not in title and '\r' not in title and '\\' not in item['title'], 'invalid citation title')
    when = date_of(item)
    year = f'  year = {{{when.year}}},\n' if when else ''
    return (f'@misc{{deGrasse-{item["id"]},\n'
            '  author = {deGrasse, Henry},\n'
            f'  title = {{{{{title}}}}},\n{year}'
            f'  url = {{{SITE}{study_link(item)}}}\n}}\n')


def document(read, title, description, content, active, ui, *, figures=False):
    """Common print-friendly pages. Only a paper or the catalog needs reader controls."""
    reader = active == 'Research'
    home = active == 'Home'
    parts = []
    for text, path in ui['nav']:
        current = ' aria-current="page"' if active == text else ''
        parts.append(f'<a href="{path}"{current}>{text}</a>')
    if home:
        parts.extend(['<a href="https://github.com/HenryDeGrasse">GitHub</a>', ui['profile'],
                      '<a href="/feed.xml">RSS</a>'])
    nav = '<nav aria-label="Primary">' + ''.join(parts) + '</nav>'
    extra = ''
    symbols, sound = '', ''
    if reader:
        extra = ('<link rel="stylesheet" href="/assets/style.css">\n'
                 '<script src="/assets/instruments.js" defer></script>')
        if figures:
            extra += '\n<script src="/assets/reader.js" defer></script>'
        symbols, sound = read('symbols.html'), read('sound.html')
    if home or active == 'About &amp; CV':
        extra = '<script src="/assets/home.js" defer></script>'
    if home:
        header = fill(read('home.html'), dict(NAV=nav))
    else:
        header = ('<header class="masthead"><a class="signature" href="/">Henry deGrasse</a>'
                  + nav + sound + '</header>')
    return fill(read('document.html'), dict(
        TITLE=escape(title), DESCRIPTION=escape(description), HEADER=header, EXTRA=extra,
        CLASS='front' if home else ('reading' if reader else 'text-page'),
        SYMBOLS=symbols, CONTENT=content))


def plain_study(p):
    url = study_link(p)
    links = []
    if p.get('pdf'):
        links.append(f'<a href="{url}{checked_name(p["pdf"])}">PDF</a>')
    if p.get('figures'):
        links.append(f'<a href="{url}#figures">Figures</a>')
    if p.get('pdf'):
        links.append(f'<a class="read-bound" href="{url}#book">Open book</a>')
    if 'discussion' in p:
        links.append(f'<a href="{discussion(p["discussion"], "post")}">LessWrong</a>')
    links.append(f'<a href="{url}#cite">Cite</a>')
    return (f'<article class="entry"><h3><a href="{url}">{escape(p["title"])}</a></h3>'
            f'<p>{escape(p["summary"])}</p><div class="more">{"".join(links)}</div></article>')


def note_list(items, archive=False):
    rows = []
    for n in items:
        host = ' <span class="elsewhere">LessWrong ↗</span>' if 'external' in n else ''
        desc = '<p>' + escape(n['summary']) + '</p>' if archive else ''
        rows.append(f'<li>{stamp(n)}<div><a href="{note_link(n)}">{escape(n["title"])}{host}</a>{desc}</div></li>')
    return '<ul class="notes">' + ''.join(rows) + '</ul>'


def desk(read, out, ui, catalog, projects, pr, game, companion, notes):
    """Plain text first, with a separate route for the full illustration."""
    studies = [p for group in catalog.values() for p, _ in group]
    sections = []
    if studies:
        all_studies = '<a class="all" href="/research/">All research →</a>' if len(studies)>2 else ''
        sections.append('<section id="research"><h2>Research</h2>' +
                        ''.join(plain_study(item) for item in studies[:2]) + all_studies + '</section>')
    if notes:
        more = '<a class="all" href="/writing/">All writing →</a>' if len(notes)>4 else ''
        sections.append('<section id="writing"><h2>Writing</h2>' + note_list(notes[:4]) + more + '</section>')
        target = out/'writing'
        target.mkdir()
        (target/'index.html').write_text(document(read, 'Writing — Henry deGrasse',
            'Notes on AI, programming and the software behind this site.',
            '<h1>Writing</h1>'+note_list(notes, archive=True), 'Writing', ui))
        for note in notes:
            if 'external' in note:
                continue
            folder = target/note['id']
            folder.mkdir()
            body = fill(read('notes/'+note['id']+'.html'), dict(PULL_REQUEST=pr))
            text = ('<article class="essay"><header>'+stamp(note)+'<h1>'+escape(note['title'])+
                    '</h1></header>'+body+'</article><p class="more"><a href="/writing/">← All writing</a></p>')
            (folder/'index.html').write_text(document(read, note['title']+' — Henry deGrasse',
                note['summary'], text, 'Writing', ui))
    builds = []
    if pr:
        builds.append(f'<li id="bend"><a href="{pr}">Bend compiler</a> · A draft patch for faster integer matches.</li>')
    if game:
        extra = f' <a href="{study_link(companion)}#book">Read the paper</a>.' if companion else ''
        builds.append('<li id="garden"><a href="/play/">Backgammon</a> · Play a game or '
                      '<a href="/play/#opening">try one opening roll</a>.'+extra+'</li>')
    if projects:
        first = projects[0]
        if first.get('source'):
            builds.append(f'<li><a href="{link(first["source"])}">{escape(first["title"])}</a>'
                          ' · '+escape(first['summary'])+'</li>')
    if builds:
        sections.append('<section id="work"><h2>Software</h2><ul class="software">'+''.join(builds)+'</ul></section>')
    home = document(read, 'Henry deGrasse — AI safety research and software engineering',
        'I study how AI agents fail and how to check their work. Research, writing and software by Henry deGrasse.',
        '\n'.join(sections), 'Home', ui)
    (out/'index.html').write_text(home)
    rows = []
    for p in projects:
        name = escape(p['title'])
        if p.get('source'):
            name = f'<a href="{link(p["source"])}">{name}</a>'
        rows.append(f'<li>{name} · {escape(p["summary"])}</li>')
    selected = ('<section><h2>Selected projects</h2><ul class="software">'+''.join(rows)+'</ul></section>'
                if rows else '')
    research = ''
    if studies:
        rows = ''.join(f'<li><a href="{study_link(p)}">{escape(p["title"])}</a>'
                       f' · {escape(p["kind"])}</li>' for p in studies[:3])
        research = '<section><h2>Selected research</h2><ul class="software">'+rows+'</ul></section>'
    about = fill(read('about.html'), dict(ELSEWHERE=ui['profile'], PROJECTS=selected, RESEARCH=research))
    (out/'about').mkdir()
    (out/'about/index.html').write_text(document(read, 'About and CV — Henry deGrasse',
        'Software engineering experience at ST6 Partners, Chewy and Wayfair, and selected projects.',
        about, 'About &amp; CV', ui))



def study_row(item, *, on_home=False):
    url = study_link(item)
    pdf = ''
    if item.get('pdf'):
        pdf = (f'<a class="pdf" aria-label="PDF · {escape(item["title"])}" '
               f'href="{url}{checked_name(item["pdf"])}">PDF {LINK_ICON}</a>')
    fragment = ' id="supportops"' if on_home and item['id'] == 'supportops' else ''
    return f'''<article class="study-row"{fragment}>
  <a class="study-link" href="{url}">
    <p class="eyebrow">{escape(item['kind'])}</p>
    <h3>{escape(item['title'])} <span class="arrow" aria-hidden="true">→</span></h3>
    <p>{escape(item.get('teaser', item['summary']))}</p>
  </a><div class="editions">{volume(item)}{pdf}</div>
</article>'''


def example(item, *, on_home=False):
    if 'example' not in item:
        return ''
    detail = item['example']
    require(isinstance(detail, dict) and set(detail) == {'question', 'answer', 'figure'},
            'expected a question, answer and figure')
    for key, limit in (('question', 300), ('answer', 450)):
        value = detail[key]
        require(isinstance(value, str) and value.strip() and len(value) <= limit, 'invalid example')
    n = detail['figure']
    require(type(n) is int and 1 <= n <= len(item.get('figures', [])), 'missing example figure')
    path = study_link(item) if on_home else ''
    return f'''<div class="example">
  <p>{escape(detail['question'])}</p>
  <details class="ledger">
    <summary>Reveal answer</summary>
    <p>{escape(detail['answer'])}</p>
    <a href="{path}#figure-{n}">See figure {n} →</a>
  </details>
</div>'''


def paper(item, source, out, read, siblings, ui):
    base = study_link(item)[1:]
    require(not (out / base).exists(), 'duplicate study')
    links, figures, index = [], [], []
    if item.get('pdf'):
        filename = checked_name(item['pdf'])
        place(source, base + filename, out, {'.pdf'})
        with (out / base / 'pages.js').open('xb') as output:
            output.writelines(book_chunks(out / base / filename))
        links.append(volume(item))
        links.append(f'<a class="button" href="{filename}">Open PDF {LINK_ICON}</a>')
    if item.get('figures'):
        links.append('<a class="text-link" href="#figures">Figures <span aria-hidden="true">↓</span></a>')
    if item.get('source'):
        links.append(f'<a class="text-link" href="{link(item["source"])}">Source on GitHub {LINK_ICON}</a>')
    if 'discussion' in item:
        links.append(f'<a class="text-link" href="{discussion(item["discussion"], "post")}">LessWrong {LINK_ICON}</a>')
    links.append('<a class="text-link" href="#cite">Cite</a>')
    require(item.get('pdf') or item.get('figures'), 'a study needs a PDF or a figure')
    for i, fig in enumerate(item.get('figures', []), 1):
        name = checked_name(fig['file'])
        header = place(source, base + name, out, {'.png'})
        w, h = struct.unpack('>II', header[16:24])
        require(w*h <= 32000000 and min(w,h) > 0, 'invalid figure dimensions')
        require(fig['alt'].strip() and fig['caption'].strip(), 'missing figure description')
        alt, caption = escape(fig['alt']), escape(fig['caption'])
        index.append(f'<a href="#figure-{i}" aria-label="Figure {i}">{i}</a>')
        figures.append(f'''<figure id="figure-{i}" tabindex="-1">
  <a class="zoom" href="{name}"><img src="{name}" width="{w}" height="{h}" loading="lazy" decoding="async" alt="{alt}"></a>
  <figcaption><a class="permalink" href="#figure-{i}">Fig. {i:02}</a> {caption}</figcaption>
  <div class="figure-tools"><a href="{name}" aria-label="Open figure {i} at full size">Full size {LINK_ICON}</a><a href="#figures">All figures ↑</a></div>
</figure>''')
    if figures:
        figures.insert(0, '<div id="figures" class="figure-list"><h2>Figures</h2>'
                       '<nav aria-label="Jump to figure">' + ''.join(index) + '</nav></div>')
    collection, adjacent = '', ''
    if item.get('collection'):
        label = item['collection']
        collection = f'<a class="series-link" href="/research/#{series_anchor(label)}">{escape(label)}</a>'
    if item.get('collection') and len(siblings) > 1:
        current = siblings.index(item)
        adjacent = '<nav class="adjacent" aria-label="In this collection">'
        for pos, title in ((current-1, '← Previous study'), (current+1, 'Next study →')):
            if 0 <= pos < len(siblings):
                paper = siblings[pos]
                adjacent += (f'<a href="{study_link(paper)}"><span class="eyebrow">{title}</span>'
                             f'{escape(paper.get("short_title", paper["title"]))}</a>')
        adjacent += '</nav>'
    body = ''.join(f'<p>{escape(p)}</p>' for p in item['body'])
    bib = bibtex(item)
    (out/base/'cite.bib').write_text(bib)
    citation = ('<section id="cite"><h2>Cite this study</h2>'
                f'<pre><code>{escape(bib.rstrip())}</code></pre>'
                f'<a href="cite.bib" download="{item["id"]}.bib">Download BibTeX</a></section>')
    issued = stamp(item)
    html = fill(read('study.html'), dict(TITLE=escape(item['title']), KIND=escape(item['kind']),
        SUMMARY=escape(item['summary']), LINKS=''.join(links), BODY=body,
        FIGURES='\n'.join(figures), COLLECTION=collection, ADJACENT=adjacent,
        EXAMPLE=example(item), CITE=citation, DATE=(' · '+issued if issued else '')))
    (out / base / 'index.html').write_text(document(read, item['title']+' — Henry deGrasse',
        item['summary'], html, 'Research', ui, figures=bool(figures)))


def library(catalog, read, out, ui):
    """Build the field guide, the reader and the homepage from the same visible set."""
    all_items, groups = [], []
    for name, members in catalog.items():
        items = [p for p, _ in members]
        all_items.extend(items)
        for p, base in members:
            paper(p, base, out, read, items, ui)
        label = escape(name) if name else 'Independent studies'
        identifier = series_anchor(name) if name else 'studies'
        rows = ''.join(study_row(p) for p in items)
        show_label = name or len(catalog) > 1
        heading = f'<h2>{label}</h2>' if show_label else '<h2 class="sr-only">Studies</h2>'
        groups.append(f'<section id="{identifier}">{heading}{rows}</section>')
    catalog_page = fill(read('research.html'), dict(STUDIES='\n'.join(groups)))
    (out/'research/index.html').write_text(document(read, 'Research — Henry deGrasse',
        'Studies by Henry deGrasse, with PDFs, figures and citations.', catalog_page, 'Research', ui))
    lead = all_items[0]
    featured = lead['id'] == 'supportops'
    url = study_link(lead)
    short = escape(lead.get('short_title', lead['title']))
    label = escape(lead.get('collection', lead['kind']))
    links = f'<a class="button" href="{url}">Read the study <span aria-hidden="true">→</span></a>'
    if lead.get('pdf'):
        links += volume(lead)
        links += f'<a class="text-link" href="{url}{checked_name(lead["pdf"])}">PDF {LINK_ICON}</a>'
    if lead.get('figures'):
        links += f'<a class="text-link" href="{url}#figures">Figures ↓</a>'
    topic = (read('supportops-note.html') if featured else
             f'<p class="series-label">{label}</p><h2 id="research-title">{short}</h2>'
             f'<p class="intro">{escape(lead["summary"])}</p>' + example(lead, on_home=True))
    additional = ''
    if len(all_items) > 1:
        next_items = ''.join(study_row(p, on_home=True) for p in all_items[1:4])
        more = ('<a class="text-link" href="/research/">All studies →</a>' if len(all_items) > 4 else '')
        additional = f'<div class="related"><h3 class="minor">More research</h3>{next_items}{more}</div>'
    if any(p.get('figures') for p in all_items):
        (out/'assets/reader.js').write_text(read('reader.js'))
    chapter = fill(read('library.html'), dict(TOPIC=topic, LINKS=links, MORE=additional))
    return chapter, escape(lead.get('teaser', lead.get('short_title', 'Papers and figures')))


def engineering(projects, pr, read, review):
    rows = []
    for p in projects:
        if review is not None and not p.get('source'):
            tag, close, action = '<div class="build">', '</div>', 'Local only'
        else:
            tag, close, action = f'<a class="build" href="{link(p["source"])}">', '</a>', 'GitHub ' + LINK_ICON
        rows.append(f'{tag}<h3>{escape(p["title"])}</h3><p>{escape(p["summary"])}</p>'
                    f'<span>{action}</span>{close}')
    patch = (fill(read('bend-note.html'), dict(PULL_REQUEST=pr)) if pr else
             '<h2 id="engineering-title">Software <em>projects</em></h2>')
    return fill(read('observatory.html'), dict(PATCH=patch,
                PROJECTS='\n'.join(rows)))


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
        place(static, name, out, {'.css','.txt','.woff2','.svg','.webp','.js'})
    src = root / 'src'
    def read(filename):
        return (src / filename).read_text()
    game = visible(manifest['game'])
    if game:
        require('index.html' in manifest['game']['files'], 'missing game page')
        for name in manifest['game']['files']:
            place(static, 'play/' + name, out, {'.html','.css','.js','.png','.wasm','.bin','.svg'})
    released = [p for p in manifest['papers'] if visible(p)]
    studies = [(p, static) for p in released]
    projects = [p for p in manifest['projects'] if visible(p)]
    if review is not None:
        studies = review['papers'] + studies
        projects = review['projects'] + projects
    catalog = grouped(studies)
    compiler = visible(manifest['compiler'])
    pr = manifest['compiler'].get('url','') if compiler else ''
    if compiler:
        require(re.fullmatch(r'https://github\.com/bendlang/bend/pull/[0-9]+', pr),'invalid PR')
    notes = writing_items(manifest)
    newsfeed(out, released, notes)
    nav = []
    if catalog:
        nav.append(('Research', '/research/'))
    if notes:
        nav.append(('Writing', '/writing/'))
    nav.append(('About &amp; CV', '/about/'))
    profile = ''
    if 'lesswrong' in site:
        profile = f'<a href="{discussion(site["lesswrong"], "profile")}">LessWrong</a>'
    ui = dict(nav=nav, profile=profile)
    companion_paper = None
    common = dict(SYMBOLS=read('symbols.html'), SOUND=read('sound.html'))
    chapters, paths, pins = [], [], []
    def destination(target, number, name, caption):
        marker = f'<b aria-hidden="true">{number}</b>'
        paths.append(f'<a class="path" href="#{target}">{marker}<span>{name}<small>{caption}</small></span>'
                     '<svg class="arr" aria-hidden="true"><use href="#arrow"/></svg></a>')
        pins.append(f'<a class="pin" href="#{target}" aria-label="{name}" tabindex="-1">{marker}</a>')
    if catalog:
        chapter, caption = library(catalog, read, out, ui)
        chapters.append(chapter)
        destination('research', 'I', 'AI safety research', caption)
    if compiler or projects:
        chapters.append(engineering(projects, pr, read, review))
        destination('engineering', 'II', 'Engineering',
                    'Bend · Which branch runs first?' if compiler else 'Software projects')
    if game:
        # A companion paper is an ordinary approved study. Never construct
        # a link from a configured ID without finding its visible edition.
        companion = manifest['game'].get('study')
        paper = next((p for p, _ in studies if p['id'] == companion and p.get('pdf')), None)
        companion_paper = paper
        link = (f'<a class="text-link" href="{study_link(paper)}#book">Read the paper '
                f'<span aria-hidden="true">→</span></a>') if paper else ''
        chapters.append(fill(read('garden.html'), dict(COMPANION=link)))
        destination('garden', 'III', 'Play Backgammon', 'Try one turn or play a full game')
    if not chapters:
        destination('about', '✦', 'About Henry', 'Experience and links')
    scene = json.loads(read('score.json'))
    scene['figure']['map'] = read('plate.map.txt')
    scene['lattice'] = json.loads(read('lattice.json'))
    scene['colors']['bg'] = '#f6efdf'
    script = read('engine.js').replace('/*SCORE*/',json.dumps(scene,separators=(',',':'))).replace('/*MARKS*/',read('marks.js'))
    (out/'assets/arrival.js').write_text(script+'\n'+read('atlas.js')+'\n'+read('interaction.js'))
    (out/'assets/style.css').write_text(read('style.css'))
    html = fill(read('page.html'), dict(**common, FALLBACK=plates.fallback(scene),
        CHAPTERS='\n'.join(chapters), PATHS='\n'.join(paths),
        MAP=fill(read('city.html'), dict(PINS='\n'.join(pins))),
        RESEARCH_LINK='<a href="#research" data-skip>Research</a>' if catalog else ''))
    (out/'city').mkdir()
    (out/'city/index.html').write_text(html)
    desk(read, out, ui, catalog, projects, pr, game, companion_paper, notes)
    if review is not None:
        for page in out.rglob('*.html'):
            source = page.read_text()
            banner = '<div class="preview-status">Local review · Contains unpublished work</div>'
            source = source.replace('</body>',banner+'</body>').replace('<body>', '<body class="review-mode">')
            page.write_text(source.replace('<body class="pages ', '<body class="pages review-mode '))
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
