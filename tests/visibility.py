"""Exercise allowlisting, invalid sources, visibility revocation and atomic input checks."""
import copy,itertools,json,shutil,sys,unittest
from base64 import b64encode
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root))
from build import render
from verify import verify


class Policy(unittest.TestCase):
    def setUp(self):
        self.work=TemporaryDirectory()
        self.addCleanup(self.work.cleanup)
        self.path=Path(self.work.name)
        for name in ('src','public'):
            shutil.copytree(root/name, self.path/name)
        self.manifest=json.loads((root/'manifest.json').read_text())
        self.site=self.path/'dist'
    def publish(self):
        if self.site.exists():shutil.rmtree(self.site)
        (self.path/'manifest.json').write_text(json.dumps(self.manifest))
        render(self.path,self.site)
        return verify(self.site,self.manifest)
    def test_combinations(self):
        m=self.manifest
        m['papers'].append({'visibility':'private','id':'unlisted','title':'non-public text'})
        m['projects'].append({'visibility':'private','title':'non-public text'})
        (self.path/'public/uncatalogued.txt').write_text('non-public text')
        for a,b,c in itertools.product(['private','public'],repeat=3):
            with self.subTest(game=a,compiler=b,brief=c):
                m['game']['visibility']=a
                m['compiler']['visibility']=b
                next(s for s in m['papers'] if s['id']=='supportops')['visibility']=c
                files=self.publish()
                index=(self.site/'index.html').read_text()
                self.assertEqual('play/index.html' in files,a=='public')
                self.assertEqual('backgammon' in index.lower(),a=='public')
                self.assertEqual('bendlang' in index,b=='public')
                self.assertEqual('research/supportops/supportops.pdf' in files,c=='public')
                self.assertEqual('research/supportops/pages.js' in files,c=='public')
                self.assertEqual('href="/research/supportops/#book"' in index,c=='public')
                city=(self.site/'city/index.html').read_text()
                self.assertEqual('data-study="/research/supportops/"' in city,c=='public')
                self.assertEqual('/research/supportops/' in (self.site/'feed.xml').read_text(),c=='public')
                self.assertEqual('research/supportops/cite.bib' in files,c=='public')
                self.assertEqual('writing/first-match/index.html' in files,b=='public')
                self.assertEqual('supportops' in index.lower(),c=='public')
                self.assertNotIn('uncatalogued.txt',files)
                self.assertNotIn('non-public text',index)
    def test_fails_closed(self):
        for bad in [None,'Public','yes',True,'unlisted']:
            self.manifest['game']['visibility']=bad
            with self.assertRaises(ValueError):self.publish()

    def test_withdrawn_writing(self):
        note = self.manifest['writing'][0]
        note['visibility']='private'
        paths=self.publish()
        self.assertNotIn('writing/'+note['id']+'/index.html',paths)
        for page in ['index.html','writing/index.html','feed.xml']:
            self.assertNotIn(note['title'],(self.site/page).read_text())
        self.manifest['writing']=[]
        paths=self.publish()
        self.assertFalse(any(path.startswith('writing/') for path in paths))
        self.assertNotIn('href="/writing/"',(self.site/'index.html').read_text())

    def test_approved_crosspost(self):
        post='https://www.lesswrong.com/posts/example/an-example'
        profile='https://www.lesswrong.com/users/example'
        self.manifest['site']['lesswrong']=profile
        self.manifest['writing'][0]['external']=post
        self.manifest['papers'][0]['discussion']=post
        paths=self.publish()
        self.assertNotIn('writing/first-match/index.html', paths)
        for path in ['index.html','writing/index.html','research/supportops/index.html','feed.xml']:
            self.assertIn(post,(self.site/path).read_text())
        self.assertIn(profile,(self.site/'index.html').read_text())
        self.manifest['compiler']['visibility']='private'
        self.manifest['papers'][0]['visibility']='private'
        self.publish()
        self.assertNotIn(post,(self.site/'feed.xml').read_text())
        self.assertNotIn(post,(self.site/'index.html').read_text())

    def test_reject_other_hosts_and_bad_routes(self):
        for url in ['https://www.lesswrong.com.example/posts/x','//example.com/posts/x',
                    'https://www.lesswrong.com/posts/a/../users/u','https://www.lesswrong.com/users/u']:
            self.manifest['writing'][0]['external']=url
            with self.assertRaises(ValueError):self.publish()
        self.manifest['writing'][0].pop('external')
        self.manifest['writing'][0]['id']='../escape'
        with self.assertRaises(ValueError):self.publish()

    def test_dates_and_unique_slugs(self):
        note=self.manifest['writing'][0]
        before=note['date']
        for invalid in ('2026-02-30','30/12/2026',None,1):
            note['date']=invalid
            with self.assertRaises(ValueError):self.publish()
        note['date']=before
        self.manifest['writing'].append(note.copy())
        with self.assertRaisesRegex(ValueError,'duplicate'):self.publish()

    def test_citation_and_feed_integrity(self):
        study=self.manifest['papers'][0]
        study['title']='Labels A & B, with 10% more detail'
        self.publish()
        feed=ET.parse(self.site/'feed.xml')
        items=feed.findall('channel/item')
        self.assertIn(study['title'],[n.findtext('title') for n in items])
        for item in items:
            self.assertEqual(item.findtext('link'),item.findtext('guid'))
        bib=self.site/'research/supportops/cite.bib'
        self.assertIn(r'A \& B, with 10\%',bib.read_text())
        bib.write_text('@misc{other}')
        with self.assertRaisesRegex(ValueError,'citation'):verify(self.site,self.manifest)
        self.publish()
        items[0].find('link').text='https://example.org/'
        feed.write(self.site/'feed.xml')
        with self.assertRaisesRegex(ValueError,'feed'):verify(self.site,self.manifest)
    def test_private_source(self):
        self.manifest['site']['visibility']='private'
        with self.assertRaises(ValueError):self.publish()
    def test_escape(self):
        self.manifest['papers'][0]['pdf']='../elsewhere.pdf'
        with self.assertRaises(ValueError):self.publish()
    def test_symlink(self):
        path=self.path/'public/play/game.js'
        path.unlink()
        path.symlink_to(self.path/'public/play/rules.js')
        with self.assertRaises(ValueError):self.publish()
    def test_bad_pdf(self):
        (self.path/'public/research/supportops/supportops.pdf').write_bytes(b'%PDF-1.7 incomplete')
        with self.assertRaises(ValueError):self.publish()
    def test_broken_link(self):
        (self.path/'public/play/index.html').write_text('<a href="missing.html">broken</a>'+' '*400)
        with self.assertRaises(ValueError):self.publish()
    def test_bad_image(self):
        (self.path/'public/research/supportops/episodes.png').write_text('incomplete')
        with self.assertRaises(ValueError):self.publish()

    def test_extra_output(self):
        self.publish()
        (self.site/'research/supportops/extra.pdf').write_bytes(b'unlisted')
        with self.assertRaisesRegex(ValueError,'file allowlist'):verify(self.site,self.manifest)

    def test_bad_illustration(self):
        target=self.path/'public/assets/art/city-1620.webp'
        target.write_bytes(target.read_bytes()[:-4])
        with self.assertRaisesRegex(ValueError,'WebP'):self.publish()

    def test_missing_drawing_runtime(self):
        self.manifest['site']['files'].remove('assets/ink.js')
        with self.assertRaisesRegex(ValueError,'drawing controls'):self.publish()

    def test_missing_drawing_pose(self):
        target=self.path/'public/assets/art/library.js'
        data=json.loads(target.read_text()[15:-2])
        data['actors'][1][1][0]=len(data['boxes'])
        target.write_text('export default '+json.dumps(data)+';\n')
        with self.assertRaisesRegex(ValueError,'drawing track'):self.publish()

    def test_bad_candidate_in_srcset(self):
        self.publish()
        path=self.site/'index.html'
        path.write_text(path.read_text().replace('<img src=', '<img srcset="absent.webp 1024w" src=', 1))
        with self.assertRaisesRegex(ValueError,'broken link'):verify(self.site,self.manifest)

    def test_stale_book(self):
        self.publish()
        path=self.site/'research/supportops/pages.js'
        path.write_text('export default "old";')
        with self.assertRaisesRegex(ValueError,'book differs'):verify(self.site,self.manifest)

    def test_large_book_and_trailing_script(self):
        source=self.path/'public/research/supportops/supportops.pdf'
        # A length crossing several chunks with padding at the very end.
        data=b'%PDF-1.6\n'+bytes(3*65536*3+1)+b'\n%%EOF\n'
        source.write_bytes(data)
        self.publish()
        module=self.site/'research/supportops/pages.js'
        self.assertEqual(module.read_bytes(), b'export default "'+b64encode(data)+b'";\n')
        with module.open('ab') as f:
            f.write(b'void 0;')
        with self.assertRaisesRegex(ValueError,'book differs'):verify(self.site,self.manifest)

    def test_mandatory_motion_assets(self):
        self.manifest['site']['files'].remove('assets/art/piazza-small.webp')
        with self.assertRaisesRegex(ValueError,'incomplete town'):self.publish()

    def test_pinned_reader(self):
        (self.path/'public/assets/pdf/worker.js').write_text('unreviewed')
        with self.assertRaisesRegex(ValueError,'altered reader'):self.publish()

    def sample(self, key, number):
        # Use only the existing published study and its assets as a fixture.
        item=copy.deepcopy(next(p for p in self.manifest['papers'] if p['id']=='supportops'))
        item.update(id=key, collection='Field guides', sequence=number, title=key.title(),
                    short_title=key.title(), teaser=key.title()+' question',
                    example={'question':'A < B?', 'answer':'Check & compare.', 'figure':2})
        folder=self.path/'public/research'
        shutil.copytree(folder/'supportops',folder/key)
        return item

    def test_companion_book_requires_a_visible_pdf_and_game(self):
        item = self.sample('companion',1)
        self.manifest['papers'].append(item)
        self.manifest['game']['study']=item['id']
        link = 'href="/research/companion/#book"'
        for game,paper,pdf in itertools.product([False,True],repeat=3):
            self.manifest['game']['visibility']='public' if game else 'private'
            item['visibility']='public' if paper else 'private'
            if pdf:
                item['pdf']='supportops.pdf'
            else:
                item.pop('pdf',None)
            files=self.publish()
            self.assertEqual(link in (self.site/'city/index.html').read_text(), game and paper and pdf)
            self.assertEqual(link in (self.site/'index.html').read_text().split('id="work"')[-1],
                             game and paper and pdf)
            self.assertEqual('research/companion/pages.js' in files, paper and pdf)

    def test_partial_then_whole_collection(self):
        first=self.sample('measure',1)
        second=self.sample('test',2)
        third=self.sample('repeat',3)
        second.update(visibility='private',title='Hidden title',teaser='Hidden example')
        self.manifest['papers'][0:0]=[third,second,first]
        self.publish()
        home=(self.site/'city/index.html').read_text()
        desk=(self.site/'index.html').read_text()
        self.assertLess(desk.index('/research/measure/'),desk.index('/research/repeat/'))
        self.assertNotIn('/research/test/',desk)
        self.assertIn('Measure question', home)
        self.assertIn('A &lt; B?',home)
        self.assertIn('Check &amp; compare.',home)
        self.assertIn('href="/research/measure/#figure-2"',home)
        self.assertNotIn('Hidden',home)
        index=(self.site/'research/index.html').read_text()
        self.assertLess(index.index('Measure question'),index.index('Repeat question'))
        self.assertNotIn('Hidden',index)
        self.assertFalse((self.site/'research/test').exists())
        one=self.site/'research/measure/index.html'
        self.assertIn('/research/repeat/',one.read_text())
        self.assertNotIn('/research/test/',one.read_text())
        second['visibility']='public'
        self.publish()
        self.assertIn('/research/test/',one.read_text())
        self.assertNotIn('/research/repeat/',one.read_text())
        first['visibility']='private'
        self.publish()
        self.assertFalse(one.exists())
        self.assertNotIn('Measure question',(self.site/'city/index.html').read_text())
        self.assertNotIn('/research/measure/',(self.site/'index.html').read_text())

    def test_bad_edition_metadata(self):
        item=self.sample('example',1)
        self.manifest['papers'].append(item)
        for changes in [dict(sequence=True),dict(sequence=0),dict(short_title='x'*46),
                        dict(teaser='x'*79),dict(example=dict(question='Why?',answer='A',figure=99))]:
            with self.subTest(changes=changes):
                self.manifest['papers'][-1]={**item,**changes}
                with self.assertRaises(ValueError):self.publish()
        self.manifest['papers'][-1]=item
        self.manifest['papers'].append(self.sample('collision',1))
        with self.assertRaisesRegex(ValueError,'sequence'):self.publish()


if __name__=='__main__':unittest.main()
