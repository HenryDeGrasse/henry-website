"""Package one Blood world, its pen pass, light and the four local casts."""
import argparse
import json
from pathlib import Path

from PIL import Image

from pack import Atlas, Painter, contours, scaled, webp, wheels

# Position of each 90 dots/metre cel sheet in the town (metres on paper).
# Projection of (-18, 1, 18), (-18, 6, -18), (18, 0, -18), then (0, 0, 0).
ORIGINS = {
    'observatory': (45-18.6, 39-36*.38512-6*.83867-18.4),
    'library': (45-36*.70711-18.6, 39-.83867-18.6),
    'garden': (45+36*.70711-18.6, 39-17.5),
    'piazza': (45-18.6, 39-10),
}


def write_module(path, data):
    path.write_text('export default '+json.dumps(data, separators=(',', ':'))+';\n')


def movement(root, name, library, out, scale=.51):
    paint = Painter(library, (root / (name+'.cast')).read_bytes())
    try:
        atlas = Atlas(paint, scale)
        actors = atlas.tracks(wheels(root, name))
        sheet, boxes = atlas.make()
    finally:
        paint.close()
    if sheet.height > 8192:
        raise ValueError('Adjust the drawing scale before packing')
    webp(sheet, out/(name+'-cast.webp'), 83)
    small = scaled(sheet, sheet.width//3)
    small.putalpha(small.getchannel('A').point(lambda x: round(x/17)*17))
    webp(small, out/(name+'-small.webp'), 76)
    data = dict(origin=ORIGINS[name], scale=scale, boxes=boxes, actors=actors)
    write_module(out/(name+'.js'), data)
    print(name, len(actors), 'tracks,', len(atlas.frames), 'frames,', len(boxes), 'poses', flush=True)


def still(shot, name, assets):
    source = (assets/(name+'.js')).read_text().removeprefix('export default ').rstrip(';\n')
    data = json.loads(source)
    scale = data['scale']
    sheet = Image.open(assets/(name+'-cast.webp')).convert('RGBA')
    start = sorted([seq[:5] for _, seq, _ in data['actors']], key=lambda q: -q[4])
    u, v = data['origin']
    for channel in (1, 0):
        for beat in start:
            ref = beat[channel]
            if ref < 0:
                continue
            x, y, w, h, ox, oy = data['boxes'][ref]
            figure = sheet.crop((x, y, x+w, y+h)).resize(
                (max(1, round(w*2/3/scale)), max(1, round(h*2/3/scale))), Image.Resampling.LANCZOS)
            shot.alpha_composite(figure, (round(u*60+(beat[2]+ox)/12), round(v*60+(beat[3]+oy)/12)))


def city(root, out):
    # Retain an even 90 x 58.5 metre field. The blank paper below it is unused.
    base = Image.open(root/'meridian.png').convert('RGBA')
    assert base.size == (5400, 4080)
    assert base.crop((0, 3510, 5400, 4080)).getbbox() is None, 'City extends past frame'
    base = base.crop((0, 0, 5400, 3510))
    for size, quality in [(800, 81), (1620, 85), (2700, 86)]:
        webp(scaled(base, size), out/f'city-{size}.webp', quality)
    # Deep zoom loads only on inspection. Adjacent strips share a margin
    # so fractional sampling at the joins never introduces seams.
    for i in range(3):
        art = base.crop((max(0, 1800*i-12), 0, min(5400, 1800*(i+1)+12), 3510))
        webp(art, out/f'city-detail-{i}.webp', 88)
    dusk = Image.open(root/'dusk.png').convert('RGBA')
    webp(scaled(dusk.crop((0, 0, 2970, 1931)), 1620), out/'city-dusk.webp', 87)
    for name in ORIGINS:
        still(base, name, out)
    base.save(root/'town-proof.png')
    webp(scaled(base, 1080), out/'city-still.webp', 84)
    lamps = [[round(float(q), 2) for q in line.split()]
             for line in (root/'meridian.lamps').read_text().splitlines()]
    pens = contours((root/'meridian.lines').read_bytes(), 2950)
    write_module(out/'city.js', dict(lamps=lamps, pens=pens))


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('name', choices=[*ORIGINS, 'city'])
    p.add_argument('--root', type=Path, required=True)
    p.add_argument('--library', type=Path)
    p.add_argument('--out', type=Path, required=True)
    args = p.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    if args.name == 'city':
        city(args.root, args.out)
    else:
        movement(args.root, args.name, args.library, args.out)


if __name__ == '__main__':
    main()
