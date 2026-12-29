"""Typeset the public SupportOps note from the cited v3 evidence.

Usage: python tools/brief.py [path/to/reports/browser_interface_pilot_v3/results.json]
The input is pinned to the reviewed public evidence. Review the prose before updating it.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
from hashlib import sha256
import json, os, subprocess, sys, urllib.request
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont as Font
from reportlab.lib.colors import HexColor
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.utils import simpleSplit

# Pin the issue date for PDF metadata and embedded font timestamps.
# Update this when the evidence or prose changes. 2026-12-29 23:10:33 UTC.
os.environ.setdefault('SOURCE_DATE_EPOCH', '1798585833')
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'public/research/supportops'
COMMIT='72fc5e76986dda8d4a4507191db80cd9e66c97fb'
REPO='HenryDeGrasse/supportops-universe'
INPUT='reports/browser_interface_pilot_v3/results.json'
URL=f'https://raw.githubusercontent.com/{REPO}/{COMMIT}/{INPUT}'
raw=Path(sys.argv[1]).read_bytes() if sys.argv[1:] else urllib.request.urlopen(URL, timeout=30).read()
if sha256(raw).hexdigest()!='e4051e08745749b9fd6a091c49e211d694767691980a91c5d888b6199332933f':
    raise SystemExit('Unexpected evidence revision. Review the data and text together.')
results=json.loads(raw)
tasks=results['study']['task_ids']
arms=['react-browser-only','react-browser']
rows=[[[e['passed'] for e in sorted(results['episodes'],key=lambda v:v['trial'])
    if e['task_id']==task and e['agent_name']==arm] for arm in arms] for task in tasks]
assert len(rows)==5 and all(len(xs)==3 for row in rows for xs in row)
assert [sum(sum(row[i]) for row in rows) for i in (0,1)]==[1,12]
assert results['requested_model']=='openai/gpt-5-mini'
OUT.mkdir(parents=True,exist_ok=True)
ink='#1b1b1a'; red='#bf213b'; grey='#52524e'; thin='#d4d4ce'; paper='#faf9f5'
def prepare_fonts(tmp):
    for name,source,weight in [('Serif','instrument-serif-latin-400-normal',400),
            ('Text','manrope',510),('Strong','manrope',730),('Mono','jetbrains-mono',485)]:
        face=TTFont(ROOT/f'public/assets/fonts/{source}.woff2')
        if 'fvar' in face: face=instantiateVariableFont(face,{'wght':weight})
        face.flavor=None
        file=tmp/f'{name}.ttf'
        face.save(file)
        pdfmetrics.registerFont(Font(name,str(file)))
def canvas(file,w,h,title):
    c=Canvas(str(file),pagesize=(w,h),invariant=1,pageCompression=1)
    c.setAuthor('Henry deGrasse');c.setTitle(title)
    c.setCreator('SupportOps Universe');c.setSubject('Measurement v3 / GPT-5 Mini')
    c.setFillColor(HexColor(paper));c.rect(0,0,w,h,stroke=0,fill=1)
    return c
def text(c,x,y,s,font='Text',size=11,col=ink):
    c.setFillColor(HexColor(col));c.setFont(font,size);c.drawString(x,y,s)
def rule(c,y,x=0,w=504):
    c.setStrokeColor(HexColor(thin));c.setLineWidth(.7);c.line(x,y,x+w,y)
def paragraph(c,y,s,width=500):
    for line in simpleSplit(s,'Text',11.2,width):
        text(c,54,y,line,size=11.2);y-=17
    return y
def chart(c):
    labels=['Refund shipping','Cancel an order','Replace an item','Issue a VIP credit','Escalate suspected fraud']
    for x,s in [(0,'Workflow'),(225,'Browser only'),(367,'Browser + tools')]:
        text(c,x,194,s,'Strong',12)
    for i,row in enumerate(rows):
        y=161-i*30
        rule(c,y+20)
        text(c,0,y,labels[i],size=12)
        for x,values in zip([229,371],row):
            for j,passed in enumerate(values):
                c.setLineWidth(1.1);c.setStrokeColor(HexColor(red if passed else '#787871'))
                c.setFillColor(HexColor(red))
                c.circle(x+j*19,y+4,5.4,stroke=1,fill=int(passed))
            text(c,x+58,y, f'{sum(values)}/3','Mono',11)
    rule(c,28)
    for x,s in [(0,'Episodes passed'),(225,'1 / 15'),(367,'12 / 15')]:
        text(c,x,4,s,'Strong',13,red if x else ink)
def story(c):
    text(c,0,215,'The missing $20 credit','Serif',29)
    text(c,0,190,'VIP credit follow-up   /   third matched trial','Mono',10,grey)
    for x,s in [(0,'Evidence'),(225,'Browser only'),(367,'Browser + tools')]:
        text(c,x,149,s,'Strong',12)
    for i,(name,a,b) in enumerate([('Ticket','Closed and tagged','Closed and tagged'),('Customer message','Credit confirmed','Credit confirmed'),('New refund on order','None','$20.00'),('Task result','Failed','Passed')]):
        y=116-34*i
        rule(c,y+20)
        for x,s in [(0,name),(225,a),(367,b)]:
            text(c,x,y,s,'Strong' if i==3 else 'Text',11.5,red if i>=2 and x==225 else ink)
def write(tmp):
    c=canvas(OUT/'supportops.pdf',612,792,'When a support agent says it is done')
    text(c,54,739,'HENRY DEGRASSE     /     SUPPORTOPS UNIVERSE','Mono',10,red)
    text(c,466,739,'NOTE  01   /   V3','Mono',9,grey)
    rule(c,722,54)
    text(c,54,664,'When a support agent says it is done','Serif',40)
    paragraph(c,628,'I gave GPT-5 Mini the same five support tasks through two interfaces. With only a browser, it passed 1 of 15 runs. With a browser and direct support tools, it passed 12 of 15. The grader checked the saved records across a simulated support desk with six apps.')
    c.saveState();c.translate(54,344);chart(c);c.restoreState()
    text(c,54,324,'Filled circles mark passes. Each row shows three trials per interface in trial order.','Text',10,grey)
    text(c,54,279,'What the transcript missed','Serif',25)
    paragraph(c,254,'In a separate follow-up, the browser agent closed a ticket and told the customer it had issued a $20 credit. The refund form had rejected an empty reason. The grader found no new refund. In the matched run with tools, the order showed the full $20.')
    text(c,54,176,'How far the comparison goes','Serif',25)
    paragraph(c,152,'These were five development tasks, four easy and one medium. None involved an interruption. The tool menu changed the prompt as well as the actions available. This pilot cannot isolate a tool effect or estimate performance across all 170 tasks.')
    rule(c,80,54)
    text(c,54,57,'supportops-universe   /   72fc5e7','Mono',9,grey)
    for x,label,doc in [(265,'Pilot results','results'),(361,'Credit walkthrough','demo_walkthrough')]:
        text(c,x,57,label,'Mono',9,red)
        c.linkURL(f'https://github.com/{REPO}/blob/{COMMIT}/docs/{doc}.md',
                  (x,51,x+pdfmetrics.stringWidth(label,'Mono',9),70),relative=0)
    text(c,526,57,'1 / 1','Mono',9,grey)
    c.save()
    for name,draw in [('episodes',chart),('credit',story)]:
        file=tmp/(name+'.pdf')
        c=canvas(file,564,310,'SupportOps Universe / '+name)
        if name=='episodes':
            text(c,30,269,'GPT-5 Mini on five development tasks','Serif',27)
            text(c,30,244,'Each circle is one trial. Filled circles mark passes.','Text',11,grey)
        c.translate(30,26 if name=='episodes' else 31);draw(c);c.save()
        subprocess.run(['pdftoppm','-png','-singlefile','-scale-to','1440',str(file),str(OUT/name)],check=True)
with TemporaryDirectory() as d:
    prepare_fonts(Path(d))
    write(Path(d))
