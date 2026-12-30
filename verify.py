"""Check the rendered tree before serving it. No third-party modules or network."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit, urljoin
from hashlib import sha256
import json
import re
from build import require, visible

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
        for key in ('href','src','poster','action','data-src','data-full','data-cast'):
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
    paths=set(site['files']) | {'index.html','assets/style.css','assets/galaxy.js'}
    if visible(manifest['game']):
        paths.update('play/'+name for name in manifest['game']['files'])
    for item in manifest['papers']:
        if not visible(item):
            continue
        base='research/'+item['id']+'/'
        paths.update({'research/index.html',base+'index.html'})
        if item.get('pdf'):
            paths.add(base+item['pdf'])
        if item.get('figures'):
            paths.add('assets/reader.js')
            paths.update(base+f['file'] for f in item['figures'])
    return paths

def check_drawing(source):
    """Each room is a data-only ES module. Catch mismatched or truncated exports."""
    require(source.startswith('export default ') and source.endswith(';\n'), 'invalid drawing module')
    drawing=json.loads(source[15:-2])
    require(drawing['w']==3348 and 0<drawing['h']<=4096 and 0<drawing['scale']<=1, 'invalid drawing scale')
    require(len(drawing['pens'])==24 and all(re.fullmatch('[M0-9 -]*',p) for p in drawing['pens']),
            'incomplete pen paths')
    boxes=drawing['boxes']
    require(boxes and drawing['actors'] and all(len(b)==6 and min(b[2:4])>0 for b in boxes),
            'missing animation cells')
    for mote,seq,spin in drawing['actors']:
        require(mote in (0,1) and seq and len(seq)%5==0 and all(type(x) is int for x in seq)
                and all(-1<=i<len(boxes) for i in seq[::5]+seq[1::5]), 'invalid drawing track')
        require(spin is None or (len(spin)==3 and spin[2]!=0), 'invalid drawing rotation')

def verify(root, manifest):
    index=(root/'index.html').read_text()
    require('<h1>Henry <em>deGrasse</em></h1>' in index and 'id="work-title"' in index,'missing landing content')
    require(len(index.encode())<128*1024, 'landing HTML exceeds budget')
    require('/play/' in index if visible(manifest['game']) else '/play/' not in index, 'play link mismatch')
    require((root/'play').exists()==visible(manifest['game']), 'play visibility mismatch')
    if visible(manifest['game']):
        require((root/'play/index.html').stat().st_size>300, 'empty play page')
    expected={item['id'] for item in manifest['papers'] if visible(item)}
    found={p.name for p in (root/'research').glob('*/') if p.is_dir()}
    require(found==expected, 'paper visibility mismatch')
    pages={}
    links=[]
    files={}
    for path in sorted(root.rglob('*')):
        require(not path.is_symlink(),'no output symlinks')
        if not path.is_file(): continue
        name=path.relative_to(root).as_posix()
        require(not any(p.startswith('.') for p in name.split('/')), 'hidden output')
        files[name]=sha(path)
        if path.suffix not in ('.html','.css','.js','.svg'): continue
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
    for name,tag,ref in links:
        if ref.startswith('data:image/') and tag in ('link','img','css'): continue
        parsed=urlsplit(ref)
        if parsed.scheme or parsed.netloc:
            require(tag=='a' and parsed.scheme=='https' and parsed.hostname in
                    ('github.com','www.linkedin.com','commons.wikimedia.org'), 'unexpected cross-origin dependency')
            continue
        dest=urlsplit(urljoin('/'+name,ref))
        target=dest.path.lstrip('/')+('index.html' if dest.path.endswith('/') else '')
        require(target in files, f'broken link {name} -> {ref}')
        if dest.fragment and target in pages:
            require(dest.fragment in pages[target],f'broken fragment {ref} in {name}')
    require(not re.search(r'<(?:script|img|link)\b[^>]*(?:href|src)="[^"]*(?:/play/|/research/|\.pdf|\.png)',index),
            'heavy dependency on the landing page')
    return files

if __name__=='__main__':
    path=Path(__file__).resolve().parent
    files=verify(path/'dist',json.loads((path/'manifest.json').read_text()))
    print(f'{len(files)} files checked, including all local links and anchors.')
