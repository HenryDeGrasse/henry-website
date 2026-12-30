"""Pack native Blood drawings into web-ready ink layers and motion tracks.

Every cel and every veil is drawn at build time by Gothic World's Blood code.
The browser only needs drawImage, per-track timing and a stable depth sort.
See public/assets/art/gothic-world-LICENSE.txt for the drawing toolkit's license.
"""
from ctypes import CDLL, c_char_p, c_float, c_size_t, c_uint32, c_void_p
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from struct import unpack_from, iter_unpack
import argparse
import hashlib
import json
import math
import numpy as np
from PIL import Image

@dataclass(frozen=True)
class Cel:
    width: int
    height: int
    x: float
    y: float
    scale: float
    cw: int
    ch: int
    cell: int
    shade: bool
    below: int
    paints: bytes
    cover: bytes
    lines: bytes


class Painter:
    def __init__(self, library, stream):
        ptr, length, integer, dec = c_void_p, c_size_t, c_uint32, c_float
        lib = CDLL(str(library.resolve()))
        lib.blood_last_trap_msg.restype = c_char_p
        lib.ink_cel.argtypes = [ptr, length] + [integer]*5 + [dec]*3 + [ptr, length]*2 + [integer]*4 + [ptr, length]
        lib.ink_hide.argtypes = [ptr, length, integer, integer] + [dec]*5 + [integer, ptr, length, ptr, length, integer]
        lib.ink_cel.restype = lib.ink_hide.restype = lib.blood_thread_leave.restype = None
        if lib.blood_thread_enter():
            raise RuntimeError('Could not enter the drawing runtime')
        self.lib = lib
        # Binary layout in city.fold_cast. Each actor owns a looping track of
        # cel, position in eighths of a dot, distance and two visibility flags.
        n, count, self.across, down, track_bytes, veil_bytes = unpack_from('<4H2I', stream)
        notes = 16 + n*32
        tracks = notes + count*8
        index = tracks + track_bytes
        veil = index + self.across*down*2
        body = veil + veil_bytes
        self.index = stream[index:veil]
        wall = np.frombuffer(stream[veil:body], dtype='<u2').reshape(-1,1024)
        self.cloth = (np.cumsum(wall, axis=1, dtype='<u2') - 1).tobytes()
        self.cels = []
        self.tracks = []
        for i in range(n):
            w,h,x,y,ppm,kind,cw,ch,colors,shadow,offset,cover,lines = unpack_from('<2H2h6H3I', stream, 16+i*32)
            k = 90 / ppm
            a = body+offset
            b,c = a+colors*3, a+colors*3+cover
            # The compiler writes the ordinal *after* incrementing its
            # counter. Shadow references are one-based, main tracks zero-based.
            self.cels.append(Cel(w,h,x*k,y*k,k,cw,ch,kind & 255,bool(kind >> 8),
                                 shadow-1,stream[a:b],stream[b:c],stream[c:c+lines]))
        for i in range(count):
            offset, beats = unpack_from('<2I', stream, notes+i*8)
            a = tracks+offset
            track = list(iter_unpack('<5H', stream[a:a+(beats & 0x7fffffff)*10]))
            self.tracks.append((bool(beats >> 31),track))
        assert all(self.cels[c.below].shade for c in self.cels if c.below>=0)

    def check(self):
        if self.lib.blood_last_trap_code():
            raise RuntimeError(self.lib.blood_last_trap_msg())

    @lru_cache(maxsize=512)
    def draw(self, idx, scale):
        c = self.cels[idx]
        zoom = c.scale*scale
        w,h = math.ceil(c.width*zoom),math.ceil(c.height*zoom)
        rgba = np.zeros((h,w,4),dtype=np.uint8)
        self.lib.ink_cel(rgba.ctypes.data,rgba.nbytes,w,0,0,w,h,0,0,zoom,
                         c.paints,len(c.paints),c.cover,len(c.cover),c.cw,c.ch,c.cell,c.shade,c.lines,len(c.lines))
        self.check()
        return rgba

    def exposed(self, idx, scale, px, py, depth):
        c = self.cels[idx]
        art = self.draw(idx,scale)
        if depth is None:
            return art
        mask = np.zeros_like(art)
        h,w = art.shape[:2]
        self.lib.ink_hide(mask.ctypes.data,mask.nbytes,w,h,1/scale,px+c.x,py+c.y,
                          py,depth,c.shade,self.index,len(self.index)//2,
                          self.cloth,len(self.cloth)//2,self.across)
        self.check()
        out = art.copy()
        out[:,:,3] = ((art[:,:,3].astype(np.uint16)*(255-mask[:,:,3])+127)//255).astype(np.uint8)
        return out

    def close(self):
        self.draw.cache_clear()
        self.lib.blood_thread_leave()


def webp(pic, file, quality):
    pic.save(file,format='WEBP',quality=quality,method=5,alpha_quality=92)

def scaled(art,width):
    return art.resize((width,round(width*art.height/art.width)),Image.Resampling.LANCZOS)


def contours(data, limit=1100):
    """Keep long profile lines in drawing order for the animated pen pass.

    Blood stores the pen in eighths of a dot, with a 64-dot overflow margin.
    Simplify only the initial contour pass. The final print keeps every mark.
    """
    paths,at=[],0
    while at<len(data):
        size,kind=unpack_from('<I8xI',data,at)
        at+=16
        end=at+size
        if kind in (1,2):
            while at<end:
                x,y,n,ink,power,when=unpack_from('<HH4B',data,at)
                at+=8
                if n>=3 and power>45:
                    points=[(x,y)]
                    length=0
                    for i in range(at,at+2*(n-1),2):
                        dx,dy=data[i]-128,data[i+1]-128
                        length+=math.hypot(dx,dy)
                        x+=dx
                        y+=dy
                        points.append((x,y))
                    if length>260:
                        paths.append((length*(.5+power/255),when,points))
                at+=3*n-2
        at=end
    def simplify(p):
        if len(p)<3: return p
        x,y=p[0]
        dx,dy=p[-1][0]-x,p[-1][1]-y
        denom=dx*dx+dy*dy or 1
        worst,pos=0,0
        for i,(u,v) in enumerate(p[1:-1],1):
            t=max(0,min(1,((u-x)*dx+(v-y)*dy)/denom))
            d=(u-x-dx*t)**2+(v-y-dy*t)**2
            if d>worst: worst,pos=d,i
        if worst>19**2: return simplify(p[:pos+1])[:-1]+simplify(p[pos:])
        return [p[0],p[-1]]
    batches=['']*24
    for _,when,points in sorted(paths,reverse=True)[:limit]:
        curve=simplify(points)
        batches[min(23,when//7)]+='M'+' '.join(f'{x//8-64} {y//8-64}' for x,y in curve)
    return batches


def wheels(root,name):
    # Axes of the parallel, front-facing gears in the projected drawing.
    # Positive periods run clockwise. A meshing tooth travels in four beats.
    if name!='observatory': return {}
    first=int((root/'observatory.start').read_text())
    pivots={first:[1674,652.915,120]}
    for i,(x,teeth) in enumerate([(1674,-32),(1449.468,24),(1898.532,24),
                                  (1273.05,-20),(2074.95,-20)]):
        pivots[first+i+6]=[x,1359.656,4*teeth]
    return pivots


class Atlas:
    """Leave an unpainted gutter between cels for subpixel drawing."""
    def __init__(self, painter, scale):
        self.paint = painter
        self.scale = scale
        self.frames = []
        self.boxes = []
        self.cached = {}
        self.by_content = {}

    def frame(self, idx, px, py, depth, hid):
        if idx<0 or hid==2:
            return -1
        c = self.paint.cels[idx]
        if not c.width or not c.height:
            return -1
        key = (idx,px,py,depth) if hid else idx
        if key in self.cached:
            return self.cached[key]
        rgba = self.paint.exposed(idx,self.scale,px,py,depth if hid else None)
        pic = Image.fromarray(rgba)
        rect = pic.getbbox()
        if not rect:
            self.cached[key] = -1
            return -1
        pic = pic.crop(rect)
        mark = (pic.size,hashlib.sha256(pic.tobytes()).digest())
        if mark not in self.by_content:
            self.by_content[mark] = len(self.frames)
            self.frames.append(pic)
        self.cached[key] = len(self.boxes)
        self.boxes.append([self.by_content[mark],round((c.x+rect[0]/self.scale)*8),round((c.y+rect[1]/self.scale)*8)])
        return self.cached[key]

    def tracks(self,spins):
        result = []
        for i,(mote,track) in enumerate(self.paint.tracks):
            seq = []
            if i in spins:
                assert len(track)==(120 if i==min(spins) else 16), 'Check the train and its period'
                track=track[:1]
            for idx,x,y,d,flags in track:
                args = (x/8,y/8,d/100)
                art = self.frame(idx,*args,flags & 3)
                shade = self.frame(self.paint.cels[idx].below,*args,(flags>>2)&3)
                seq.extend((art,shade,x,y,d))
            if any(q>=0 for q in seq[::5]):
                result.append([int(mote),seq,spins.get(i)])
        return result

    def make(self):
        gap = 4
        width = 3072
        rows = []
        pos = {}
        height = gap
        for i in sorted(range(len(self.frames)),key=lambda i:-self.frames[i].height):
            w,h = self.frames[i].size
            assert w+2*gap<=width
            for row in rows:
                if row[0]+w+gap<=width:
                    break
            else:
                row = [gap,height]
                rows.append(row)
                height+=h+gap
            pos[i]=tuple(row)
            row[0]+=w+gap
        sheet=Image.new('RGBA',(width,height+(-height%3)))
        for i,pic in enumerate(self.frames):
            sheet.paste(pic,pos[i])
        boxes = [[*pos[i],*self.frames[i].size,x,y] for i,x,y in self.boxes]
        return sheet,boxes


def plate(root,name,widths,paint,out,scale):
    base = Image.open(root/(name+'.png')).convert('RGBA')
    atlas = Atlas(paint,scale)
    actors = atlas.tracks(wheels(root,name))
    sheet,boxes = atlas.make()
    print(name,'sheet',sheet.size,'tracks',len(actors),'unique',len(atlas.frames),'poses',len(boxes),flush=True)
    if sheet.height>8192:
        raise ValueError('Adjust the drawing scale before packing')
    shot = base.copy()
    start = sorted([seq[:5] for _,seq,_ in actors],key=lambda q:-q[4])
    for channel in (1,0):
        for beat in start:
            ref = beat[channel]
            if ref<0: continue
            x,y,w,h,ox,oy = boxes[ref]
            figure = sheet.crop((x,y,x+w,y+h)).resize((round(w/scale),round(h/scale)),Image.Resampling.LANCZOS)
            shot.alpha_composite(figure,(round((beat[2]+ox)/8),round((beat[3]+oy)/8)))
    shot.save(root/(name+'-proof.png'))
    webp(scaled(shot,640),out/(name+'-still-640.webp'),83)
    for width in widths:
        webp(scaled(base,width),out/f'{name}-{width}.webp',88 if width<=1280 else 86)
    webp(sheet,out/(name+'-cast.webp'),83)
    small=scaled(sheet,sheet.width//3)
    small.putalpha(small.getchannel('A').point(lambda x: round(x/17)*17))
    webp(small,out/(name+'-small.webp'),76)
    pens=contours((root/(name+'.lines')).read_bytes())
    data = dict(w=base.width,h=base.height,scale=scale,boxes=boxes,actors=actors,pens=pens)
    (out/(name+'.js')).write_text('export default '+json.dumps(data,separators=(',',':'))+';\n')
    print('Sizes (KiB):',[(p.name,round(p.stat().st_size/1024)) for p in sorted(out.glob(name+'*'))],flush=True)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('name',choices=['library','garden','observatory'])
    p.add_argument('--root',type=Path,required=True)
    p.add_argument('--library',type=Path,required=True)
    p.add_argument('--out',type=Path,required=True)
    p.add_argument('--scale',type=float,default=.51)
    args=p.parse_args()
    args.out.mkdir(parents=True,exist_ok=True)
    painter=Painter(args.library,(args.root/(args.name+'.cast')).read_bytes())
    try:
        plate(args.root,args.name,[640,1280,2976],painter,args.out,args.scale)
    finally:
        painter.close()
