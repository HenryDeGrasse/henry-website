"""Small tactile illustrations for the project index, drawn as SVG paths."""
from html import escape
import math

def wrap(body,defs=''):
    return f'<svg aria-hidden="true" viewBox="0 0 480 304" fill="none" xmlns="http://www.w3.org/2000/svg"><defs>{defs}</defs>{body}</svg>'

def pattern(label,radius,ink='#f5f3e9',pitch=5):
    c=pitch/2
    return f'<pattern id="{label}" patternUnits="userSpaceOnUse" width="{pitch}" height="{pitch}"><circle cx="{c}" cy="{c}" r="{radius}" fill="{ink}"/></pattern>'

def dice():
    defs=''.join(pattern('die'+str(i),r,pitch=5) for i,r in enumerate([1.05,1.6,2.0]))
    positions={1:[(50,50)],2:[(24,24),(76,76)],3:[(24,24),(50,50),(76,76)],
               4:[(24,24),(76,24),(76,76),(24,76)],5:[(24,24),(76,24),(76,76),(24,76),(50,50)],
               6:[(x,y) for x in [24,76] for y in [24,50,76]]}
    # Each face uses a projection of two unit cube vectors. The pips share
    # that projection, so they remain correctly foreshortened.
    def die(x,y,scale,angle,values):
        out=f'<g transform="translate({x} {y}) rotate({angle}) scale({scale})">'
        for i,(tx,ty,ux,uy,vx,vy) in enumerate([(-90,-47,92,-51,88,53),(-90,-47,88,53,0,99),(-2,6,92,-51,0,99)]):
            out+=f'<g transform="matrix({ux/100} {uy/100} {vx/100} {vy/100} {tx} {ty})">'
            out+='<rect width="100" height="100" rx="7" fill="#1d1d1c"/>'
            out+=f'<rect width="100" height="100" rx="7" fill="url(#die{[2,1,0][i]})" stroke="#d3d2ca" stroke-width="1.25"/>'
            for px,py in positions[values[i]]:
                col='#ff3954' if values[i]==1 else ('#141414' if i<2 else '#f3f1e8')
                out+=f'<circle cx="{px}" cy="{py}" r="10.6" fill="#151515"/><circle cx="{px}" cy="{py}" r="8.35" fill="{col}"/>'
            out+='</g>'
        return out+'</g>'
    return wrap(die(308,126,.88,15,[2,3,6])+die(175,170,1.01,-12,[5,1,4]),defs)
def envelope():
    defs=pattern('letter',1.5)+pattern('fold',1.1)+pattern('cover',1.8)+pattern('shadow',.72)
    body='''<g transform="translate(240 156) rotate(-9)">
    <path d="M-114-45L-8-118Q0-123 8-118L114-45V99H-114Z" stroke="#aeadab" fill="url(#shadow)"/>
    <g transform="rotate(8 20 -22)"><rect x="-84" y="-110" width="168" height="151" fill="#1a1a19" stroke="#eae9df" stroke-width="1.5"/>
    <path d="M-74-100H74V28H-74Z" stroke="#96958d" stroke-dasharray="2 4"/>
    <path d="M-57-87H-18M25-87H57" stroke="#b4b4ad" stroke-width="2.5" stroke-dasharray="2 3"/>
    <text text-anchor="middle" x="0" y="-26" fill="#ff4a62" font-family="Instrument Serif,serif" font-size="66" font-style="italic">$20</text>
    <path d="M-50-12H50M-50-1H39" stroke="#e0dfd9" stroke-width="3" stroke-dasharray="2 3"/></g>
    <path d="M-114-45L0 31L114-45V99H-114Z" fill="#1d1d1c"/>
    <path d="M-114-45L0 31L-114 99Z" fill="url(#letter)" stroke="#d6d4ca"/>
    <path d="M114-45L0 31L114 99Z" fill="url(#fold)" stroke="#b1b0a9"/>
    <path d="M-114 99L-10 24Q0 16 10 24L114 99Z" fill="#1d1d1c" stroke="#191919" stroke-width="5"/>
    <path d="M-114 99L-10 24Q0 16 10 24L114 99Z" fill="url(#cover)" stroke="#ebebe1" stroke-width="1.3"/></g>'''
    return wrap(body,defs)

def chip():
    """A die with branching circuit traces and one path lit up."""
    defs = pattern('wafer', 1.45, pitch=4.5) + pattern('silicon', .86)
    out='<g transform="translate(240 151) rotate(10)">'
    for side in range(4):
        out+=f'<g transform="rotate({side*90})">'
        for pin in range(-5,6):
            x=pin*14
            out+=f'<path d="M{x-3} -93v-23h6v23Z" fill="url(#wafer)" stroke="#d7d6cc"/>'
        out+='</g>'
    out+='<rect x="-96" y="-96" width="192" height="192" rx="9" fill="#191918" stroke="#deddd1" stroke-width="2"/>'
    out+='<rect x="-89" y="-89" width="178" height="178" rx="6" fill="url(#silicon)" stroke="#99988e"/>'
    out+='<rect x="-66" y="-67" width="132" height="134" rx="4" fill="#171716" stroke="#b9b8ac" stroke-width="2"/>'
    out+='<circle cx="-77" cy="-77" r="4" fill="#ff425d"/>'
    out+='<path d="M-45 0h26l30-42h32M-19 0l30 42h32" stroke="#d4d4c8" stroke-width="3" stroke-dasharray="3 3"/>'
    out+='<path d="M-45 0h88" stroke="#ff3c59" stroke-width="3.4"/>'
    for x,y in [(-45,0),(43,0),(43,-42),(43,42)]:
        ink='#ff3c59' if y==0 else '#f5f3e9'
        out+=f'<circle cx="{x}" cy="{y}" r="7.2" fill="#151515" stroke="{ink}" stroke-width="3.5"/>'
    return wrap(out+'</g>',defs)

def fallback(sc):
    # The same marks stay readable when JavaScript or a canvas is unavailable.
    layer=sc['layers'][0]
    rows={}
    for i,j,ch,v in layer['letters']:
        rows.setdefault(j,[' ']*100)[i]=ch
    out='<svg viewBox="0 0 1920 1080" width="1920" height="1080" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet">'
    out+='<g font-family="monospace" font-size="15.7" font-weight="bold" fill="#d9d8ce" xml:space="preserve">'
    for j,row in rows.items():
        line=''.join(row).rstrip()
        out+=f'<text x="0" y="{j*14.4+12:.1f}" textLength="{len(line)*9.6:.1f}" lengthAdjust="spacingAndGlyphs">'+escape(line).replace(' ','&#160;')+'</text>'
    out+='</g>'
    grid=sc['figure']['map'].splitlines()
    for vals,r,ink in [('#@',2.5,'#f5f3e9'),('.',1.55,'#a09f9a')]:
        segs=[]
        for j,row in enumerate(grid):
            k=0
            while k<len(row):
                if row[k] not in vals:
                    k+=1
                    continue
                start=k
                while k<len(row) and row[k] in vals: k+=1
                segs.append(f'M{(start+.5)*6.505:.1f} {(j+.5)*12.2727:.1f}h{max(.1,(k-start-1)*6.505+.1):.1f}')
        out+=f'<path d="{"".join(segs)}" stroke="{ink}" stroke-width="{r*2}" stroke-dasharray=".1 6.405" stroke-linecap="round" fill="none"/>'
    return out+'<rect width="16" height="36" x="952" y="522" fill="#fb304d"/></svg>'
