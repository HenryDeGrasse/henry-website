"""Exercise allowlisting, invalid sources, visibility revocation and atomic input checks."""
import itertools,json,shutil,sys,unittest
from pathlib import Path
from tempfile import TemporaryDirectory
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
                self.assertEqual('supportops' in index.lower(),c=='public')
                self.assertNotIn('uncatalogued.txt',files)
                self.assertNotIn('non-public text',index)
    def test_fails_closed(self):
        for bad in [None,'Public','yes',True,'unlisted']:
            self.manifest['game']['visibility']=bad
            with self.assertRaises(ValueError):self.publish()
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


if __name__=='__main__':unittest.main()
