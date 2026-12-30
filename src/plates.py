"""Text and stipple fallback for the opening canvas."""
from html import escape


def fallback(sc):
    # The same marks stay readable when JavaScript or a canvas is unavailable.
    layer=sc['layers'][0]
    rows={}
    for i,j,ch,v in layer['letters']:
        rows.setdefault(j,[' ']*100)[i]=ch
    out='<svg viewBox="0 0 1920 1080" width="1920" height="1080" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet">'
    out+='<g font-family="monospace" font-size="15.7" font-weight="bold" fill="#183450" xml:space="preserve">'
    for j,row in rows.items():
        line=''.join(row).rstrip()
        out+=f'<text x="0" y="{j*14.4+12:.1f}" textLength="{len(line)*9.6:.1f}" lengthAdjust="spacingAndGlyphs">'+escape(line).replace(' ','&#160;')+'</text>'
    out+='</g>'
    grid=sc['figure']['map'].splitlines()
    for vals,r,ink in [('#@',2.5,'#1a3a58'),('.',1.55,'#726253')]:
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
    return out+'<rect width="16" height="36" x="952" y="522" fill="#9f422e"/></svg>'
