"""Draw the city and the four casts. No part of this program runs on the server."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parent
ROOMS = ('library', 'observatory', 'garden')
CASTS = (*ROOMS, 'piazza')


def studio(folder, cache):
    pin = json.loads((ROOT / 'pinned.json').read_text())
    base = 'https://raw.githubusercontent.com/kevintngo/gothic-world/' + pin['revision'] + '/'
    # Allow only pinned source files. A cached checkout can have other files
    # and local edits. Neither can be included in a build.
    for name, expected in pin['sources'].items():
        if not name.startswith('src/') and name not in ('package.lock', 'package.blood', 'LICENSE'):
            raise ValueError(name)
        if '..' in Path(name).parts:
            raise ValueError(name)
        source = cache / name
        if source.is_file():
            data = source.read_bytes()
        else:
            data = subprocess.check_output(['curl', '--disable', '--fail', '--silent', '--show-error',
                                            '--max-time', '45', '--retry', '3', base + name])
        if hashlib.sha256(data).hexdigest() != expected:
            raise ValueError(f'Unexpected content for {name}. Use an empty cache and try again.')
        if not source.is_file():
            source.parent.mkdir(parents=True, exist_ok=True)
            source.write_bytes(data)
        dest = folder / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
    for name in ROOMS:
        for file in (f'src/rooms/{name}.blood', f'src/folk_{name}.blood'):
            shutil.copyfile(ROOT / file, folder / file)
    for file in ('meridian.blood', 'folio.blood', 'vista.blood'):
        shutil.copyfile(ROOT / file, folder / 'src' / file)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--blood', default='blood', help='Blood 0.0.26 executable')
    parser.add_argument('--cache', type=Path, help='Reuse checked visual source files here')
    parser.add_argument('--out', type=Path, required=True, help='Directory for web assets')
    parser.add_argument('--cast', action='append', choices=CASTS, help='Rebuild only this cast')
    args = parser.parse_args()
    exe = shutil.which(args.blood)
    if not exe:
        parser.error('Blood is missing. Supply --blood /path/to/blood')
    exe = Path(exe).resolve()
    if not subprocess.check_output([exe, '--version'], text=True).startswith('blood 0.0.26 '):
        parser.error('Use Blood 0.0.26 for this version of the renderer.')
    with TemporaryDirectory(prefix='meridian-') as tmp:
        folder = Path(tmp)
        city = folder / 'city'
        compiled = folder / ('ink.dylib' if sys.platform == 'darwin' else 'ink.so')
        pen = folder / 'folio'
        results = folder / 'export'
        studio(city, args.cache or folder / 'cache')
        subprocess.run([exe, 'build', 'city.web', '--emit', 'cdylib', '-o', compiled], cwd=city, check=True)
        subprocess.run([exe, 'build', 'city.folio.main', '-o', pen], cwd=city, check=True)
        for name in args.cast or CASTS:
            subprocess.run([pen, name, folder], cwd=city, check=True)
            subprocess.run([sys.executable, '-B', ROOT / 'town.py', name, '--root', folder,
                            '--library', compiled, '--out', results], check=True)
        if not args.cast:
            vista = folder / 'vista'
            subprocess.run([exe, 'build', 'city.vista.main', '-o', vista], cwd=city, check=True)
            for light in ('day', 'dusk'):
                subprocess.run([vista, folder, light], cwd=city, check=True)
            subprocess.run([sys.executable, '-B', ROOT / 'town.py', 'city', '--root', folder,
                            '--out', results], check=True)
        shutil.copyfile(city / 'LICENSE', results / 'gothic-world-LICENSE.txt')
        args.out.mkdir(parents=True, exist_ok=True)
        for f in results.iterdir():
            shutil.copyfile(f, args.out / f.name)


if __name__ == '__main__':
    main()
