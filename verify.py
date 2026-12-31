"""Check the rendered tree before serving it. No third-party modules or network."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit, urljoin
from hashlib import sha256
import json
import re
from xml.etree import ElementTree as ET
from build import (SITE, bibtex, book_chunks, discussion, note_link, require,
                   study_link, visible, writing_items)

# Pinned upstream distribution and exact reviewed audio modules. A damaged
# worker, an unexpected substitution or an incomplete MP3 must stop a release.
PINNED = {
    'assets/pdf/LICENSE.txt': '0d542e0c8804e39aa7f37eb00da5a762149dc682d7829451287e11b938e94594',
    'assets/pdf/core.js': '522ad2c83bc8a0010e7f0cc60d0892b77c8d2bf2c9702dc12288311d94270f42',
    'assets/pdf/worker.js': 'b4c8353ded0d88d2e2009574a29eb4e0c3ff7e942ecdf51ef5f71566a9667f31',
    'assets/sound/rose.js': '473a7b06bebebc53a1e12582e215655aff70a0e3afaab856e69c9d572aa41ce2',
    'assets/sound/leaves.js': '9a5fc6d61fbd87ff2c6c727ef965555a7c28a7009b64e10b0ccd5f4000f73456',
    'assets/sound/lute.js': '6f5a09f111e82134d2762cf0c90cc5c7a539c0f703f7e94bc851262784580b49',
}

class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids=set()
        self.refs=[]
    def handle_starttag(self, tag, attrs):
        attr=dict(attrs)
        if 'id' in attr:
            require(attr['id'] not in self.ids, f'duplicate id {attr["id"]}')
            self.ids.add(attr['id'])
        require(not any(key.startswith('on') for key,_ in attrs),'inline handler')
        require(tag not in ('base','iframe','object','embed'), 'embedded content')
        if tag=='script':
            require(attr.get('src'), 'only external local scripts are supported')
        for key in ('srcset', 'data-srcset'):
            if key in attr:
                for option in attr[key].split(','):
                    pieces=option.strip().split()
                    require(len(pieces)==2 and re.fullmatch(r'[1-9][0-9]*w',pieces[1]), 'bad image candidate')
                    self.refs.append((tag,pieces[0]))
        for key in ('href','src','poster','action','data-src','data-study','data-pdf'):
            if key in attr:
                self.refs.append((tag,attr[key]))

def sha(file):
    h=sha256()
    with file.open('rb') as f:
        for block in iter(lambda:f.read(131072),b''):
            h.update(block)
    return h.hexdigest()

def approved_files(manifest):
    """Independently enumerate every byte eligible for this release."""
    site=manifest['site']
    require(visible(site), 'site not released')
    paths=set(site['files']) | {'index.html','assets/style.css','assets/arrival.js',
                               'city/index.html','about/index.html','feed.xml'}
    notes=writing_items(manifest)
    if notes:
        paths.add('writing/index.html')
        paths.update('writing/'+n['id']+'/index.html' for n in notes if 'external' not in n)
    if visible(manifest['game']):
        paths.update('play/'+name for name in manifest['game']['files'])
    for item in manifest['papers']:
        if not visible(item):
            continue
        base='research/'+item['id']+'/'
        paths.update({'research/index.html',base+'index.html',base+'cite.bib'})
        if item.get('pdf'):
            paths.add(base+item['pdf'])
            paths.add(base+'pages.js')
        if item.get('figures'):
            paths.add('assets/reader.js')
            paths.update(base+f['file'] for f in item['figures'])
    return paths

def check_drawing(source):
    """Each room is a data-only ES module. Catch mismatched or truncated exports."""
    require(source.startswith('export default ') and source.endswith(';\n'), 'invalid drawing module')
    drawing=json.loads(source[15:-2])
    if 'pens' in drawing:
        require(len(drawing['pens'])==24 and any(drawing['pens'])
                and all(re.fullmatch('[M0-9 -]*',p) for p in drawing['pens']), 'incomplete pen paths')
        require(drawing['lamps'] and all(len(p)==3 and 0<p[0]<90 and 0<p[1]<58.5
                for p in drawing['lamps']), 'missing city lights')
        return
    require(len(drawing['origin'])==2 and 0<drawing['scale']<=1, 'invalid drawing scale')
    boxes=drawing['boxes']
    require(boxes and drawing['actors'] and all(len(b)==6 and min(b[2:4])>0 for b in boxes),
            'missing animation cells')
    for mote,seq,spin in drawing['actors']:
        require(mote in (0,1) and seq and len(seq)%5==0 and all(type(x) is int for x in seq)
                and all(-1<=i<len(boxes) for i in seq[::5]+seq[1::5]), 'invalid drawing track')
        require(spin is None or (len(spin)==3 and spin[2]!=0), 'invalid drawing rotation')

def verify(root, manifest):
    index=(root/'index.html').read_text()
    city=(root/'city/index.html').read_text()
    require('<h1>Henry deGrasse</h1>' in index and 'href="/city/"' in index and
            'href="/about/"' in index and 'href="/feed.xml"' in index, 'missing homepage content')
    require('<h1>Henry <em>deGrasse</em></h1>' in city and 'id="work-title"' in city,'missing city content')
    require(len(index.encode())<32*1024 and len(city.encode())<128*1024, 'landing HTML exceeds budget')
    for page in (index, city):
        require(('/play/' in page)==visible(manifest['game']), 'play link mismatch')
    require((root/'play').exists()==visible(manifest['game']), 'play visibility mismatch')
    if visible(manifest['game']):
        require((root/'play/index.html').stat().st_size>300, 'empty play page')
    expected={item['id'] for item in manifest['papers'] if visible(item)}
    found={p.name for p in (root/'research').glob('*/') if p.is_dir()}
    require(found==expected, 'paper visibility mismatch')
    released=[p for p in manifest['papers'] if visible(p)]
    notes=writing_items(manifest)
    items={SITE+study_link(p):p for p in released}
    for p in released:
        require((root/study_link(p)[1:]/'cite.bib').read_text()==bibtex(p),'citation mismatch')
    for n in notes:
        href=note_link(n)
        url=SITE+href if href.startswith('/') else href
        require(url not in items,'duplicate feed item')
        items[url]=n
    feed=ET.parse(root/'feed.xml').getroot()
    records=feed.findall('channel/item')
    require(feed.tag=='rss' and feed.get('version')=='2.0' and len(records)==len(items),
            'publication feed mismatch')
    for entry in records:
        url=entry.findtext('link')
        require(url in items and url==entry.findtext('guid') and
                entry.findtext('title')==items.pop(url)['title'],'unapproved feed item')
    require(not items,'missing feed items')
    pages={}
    links=[]
    files={}
    books={f"research/{p['id']}/pages.js": root/'research'/p['id']/p['pdf']
           for p in manifest['papers'] if visible(p) and p.get('pdf')}
    for path in sorted(root.rglob('*')):
        require(not path.is_symlink(),'no output symlinks')
        if not path.is_file(): continue
        name=path.relative_to(root).as_posix()
        require(not any(p.startswith('.') for p in name.split('/')), 'hidden output')
        files[name]=sha(path)
        if name in books:
            # Check the entire envelope and payload, including the absence
            # of trailing script. No large base64 string is held in memory.
            with path.open('rb') as module:
                require(all(module.read(len(chunk))==chunk for chunk in book_chunks(books[name]))
                        and not module.read(1), 'book differs from PDF')
            continue
        if path.suffix not in ('.html','.css','.js','.svg','.xml','.bib'): continue
        source=path.read_text()
        require(not re.search(r'%%[A-Z_]+%%',source),'unresolved template token')
        require('Local review ·' not in source and '127.0.0.1' not in source and '/Users/' not in source,'local metadata')
        if path.suffix=='.html':
            parsed=Links()
            parsed.feed(source)
            pages[name]=parsed.ids
            links.extend((name,tag,ref) for tag,ref in parsed.refs)
        if path.suffix=='.css':
            links.extend((name,'css',s.strip(chr(39)+chr(34))) for s in re.findall(r'url\(([^)]+)\)', source))
        if path.suffix=='.js':
            if name.startswith('assets/art/'):
                check_drawing(source)
            links.extend((name,'js',s) for s in re.findall(r"""\bfrom\s+['"]([.]/[^'"]+)['"]""",source))
    require(set(files)==approved_files(manifest),'release differs from file allowlist')
    require({'assets/ink.css','assets/ink.js','assets/art/gothic-world-LICENSE.txt'}<=files.keys(),
            'missing drawing controls or attribution')
    art = {'city.js', 'city-still.webp', 'city-dusk.webp'}
    art.update('city-'+size+'.webp' for size in ['800','1620','2700','detail-0','detail-1','detail-2'])
    art.update(place+file for place in ['library','observatory','garden','piazza']
               for file in ['.js','-cast.webp','-small.webp'])
    require(all('assets/art/'+name in files for name in art),'incomplete town')
    require({'assets/instruments.js','assets/book.js','assets/book.css'}<=files.keys(), 'missing book viewer')
    require(all(files.get(k)==v for k,v in PINNED.items()), 'altered reader or sound')
    for name,tag,ref in links:
        if ref.startswith('data:image/') and tag in ('link','img','css'): continue
        parsed=urlsplit(ref)
        if parsed.scheme or parsed.netloc:
            if tag=='a' and parsed.hostname=='www.lesswrong.com':
                discussion(ref, 'profile' if parsed.path.startswith('/users/') else 'post')
                continue
            require(tag=='a' and parsed.scheme=='https' and parsed.hostname in
                    ('github.com','www.linkedin.com','commons.wikimedia.org'), 'unexpected cross-origin dependency')
            continue
        dest=urlsplit(urljoin('/'+name,ref))
        target=dest.path.lstrip('/')+('index.html' if dest.path.endswith('/') else '')
        require(target in files, f'broken link {name} -> {ref}')
        if dest.fragment and target in pages:
            require(dest.fragment in pages[target],f'broken fragment {ref} in {name}')
    for page in (index,city):
        require(not re.search(r'<(?:script|img|link)\b[^>]*(?:href|src)="[^"]*(?:/play/|/research/|\.pdf|\.png)',page),
                'heavy dependency on the landing page')
    allowed={'/assets/home.js','/assets/hill.webp','/assets/fonts.css','/assets/pages.css',
             '/assets/star.svg','/feed.xml'}
    require(all(ref in allowed for name,tag,ref in links if name=='index.html'
                and tag in {'img','script','link'}), 'unexpected homepage dependency')
    return files

if __name__=='__main__':
    path=Path(__file__).resolve().parent
    files=verify(path/'dist',json.loads((path/'manifest.json').read_text()))
    print(f'{len(files)} files checked, including all local links and anchors.')
