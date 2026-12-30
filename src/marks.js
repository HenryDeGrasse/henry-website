// The hand-written half and the stippled half close over the same little
// rose. It opens like a compass, then settles into the paving of the square.
const ink='#163454',teal='#185a60',rust='#9a442b',gilt='#be7e24';
const o=SC.layers[0], marks=[];
for(const [i,j,ch,v] of o.letters) {
  marks.push({x:(i+.5)*o.cw-W/2,y:(j+.5)*o.cw*1.50-H/2,ch,r:o.cw*.31,
    opacity:Math.min(.98,.28+.79*(v/255)**.85)});
}
for(const d of dots) marks.push({x:d.x-W/2,y:d.y-H/2,ch:'',r:d.r*(d.big?1.14:1.22),
  opacity:d.hi?1:(d.big?.91:.44)});
canvas.dataset.marks=marks.length;
const dict=[...new Set(marks.map(m=>m.ch).filter(Boolean))],cell=Math.ceil(o.cw*2.25),stride=cell*3;
const type=document.createElement('canvas');
type.width=stride*dict.length;type.height=stride;
const pen=type.getContext('2d');
pen.scale(3,3);
pen.font='bold '+o.cw*1.6+'px Menlo, "Courier New", monospace';
pen.textAlign='center';pen.fillStyle=ink;
dict.forEach((ch,i)=>pen.fillText(ch,(i+.5)*cell,cell/2+o.cw*.575));
for (const [i,m] of marks.entries()) {
  m.slot=dict.indexOf(m.ch)*stride;
  m.dir=m.x<0?1:-1;
  m.bend=1-sstep(380,990,Math.abs(m.x));
  const distance=Math.hypot(m.x,m.y);
  m.delay=350+distance*.48+120*rnd();
  m.span=1260+405*rnd();
  m.progress=(i*.61803398875+.0073)%1;
  m.word=i%5===1;
  m.turn=4.3+1.8*rnd();
  m.filament=(rnd()-.5)*.24;
  m.hue=[ink,teal,ink,gilt,rust,ink][Math.floor(rnd()*6)];
}
function heading(title,shift){
  const rect=title.getBoundingClientRect(), mask=document.createElement('canvas');
  const c=mask.getContext('2d',{willReadFrequently:true});
  mask.width=Math.ceil(rect.width+28);mask.height=Math.ceil(rect.height+24);
  c.textBaseline='alphabetic';
  for(const run of title.querySelectorAll('span,em')){
    const st=getComputedStyle(run),box=run.getBoundingClientRect();
    const baseline=run.querySelector('.baseline').getBoundingClientRect().top;
    c.fillStyle=run.tagName==='EM'?'#f00':'#00f';
    c.font=st.fontStyle+' '+st.fontWeight+' '+st.fontSize+' '+st.fontFamily;
    if('letterSpacing' in c)c.letterSpacing=st.letterSpacing;
    c.fillText(run.textContent,box.left-rect.left+14,baseline-rect.top+10);
  }
  const data=c.getImageData(0,0,mask.width,mask.height).data,points=[];
  for(let k=0;k<data.length;k+=4) if(data[k+3]>96) {
    points.push([k/4%mask.width+rect.left-14,Math.floor(k/4/mask.width)+rect.top-shift-10,data[k]>128?rust:ink]);
  }
  return points;
}
function circle(x,y,r,alpha,color){
  if(alpha<.02 || r<.1)return;
  g.globalAlpha=alpha;
  g.fillStyle=color;
  if(r<.91){g.fillRect(x-r*.88,y-r*.88,r*1.76,r*1.76);return}
  g.beginPath();g.arc(x,y,r,0,TAU);g.fill();
}
function rose(x,y,r,spin,flat,alpha,press,open) {
  if(alpha<.01)return;
  g.save();
  g.translate(x,y);
  g.scale(r/100,flat*r/100);
  g.rotate(spin);
  function wheel(rad,width,color,opacity=1,fill=''){
    g.beginPath();g.arc(0,0,rad,0,TAU);
    g.globalAlpha=opacity*alpha;
    if(fill){g.fillStyle=fill;g.fill()}
    g.strokeStyle=color;g.lineWidth=width;g.stroke();
  }
  wheel(94,4,'#66401a',1,'#be832e');
  wheel(86,3,'#ffe19d',1,'#143654');
  wheel(75,1.9,'#ffe198',1,'#fff4d3');
  if(open>.01){
    wheel(106+open*33,1.1,gilt,.86*open);
    wheel(127+open*43,1.2,gilt,.6*open);
    g.save();g.rotate(-spin*1.8);
    for (let j=0;j<64;j++){
      g.beginPath();
      g.moveTo(0,-(101+open*32));g.lineTo(0,-(104+open*(j%8===0?59:j%2===0?45:38)));
      g.lineWidth=j%8===0?2.8:1.2;
      g.strokeStyle=j%8===0?ink:gilt;
      g.globalAlpha=alpha*open*.9;
      g.stroke();g.rotate(TAU/64);
    }
    g.restore();
  }
  g.globalAlpha=alpha;
  for(let j=0;j<16;j++){
    const long=j%2===0?90:62;
    for(const side of [-1,1]) {
      g.beginPath();g.moveTo(0,0);g.lineTo(0,-long);g.lineTo(side*9.4,-24);g.closePath();
      g.fillStyle=side===1?(j%2===0?ink:teal):(j%2===0?'#c58d35':'#edc56c');
      g.fill();
    }
    g.rotate(TAU/16);
  }
  wheel(12,3,'#503d24',1,press>.6?'#fff6ae':'#efa830');
  g.restore();
}
function drawMarks(ms,near) {
  const press=ms ? sstep(0,367,ms)-.29*sstep(373,607,ms) : near;
  const spring=ms ? sstep(339,960,ms) : 0;
  const advance=ms ? sstep(757,2490,ms) : 0;
  const ax=w*.5,ay=homeY+zoom*6;
  const size=Math.max(9.8,25.1*zoom);
  const spread=Math.min(w,h)*.135;
  const open=spring*(1-sstep(1220,2330,ms));
  const release=sstep(355,682,ms);
  const settled=ms ? finalBox : {x:0,y:0,scale:0};
  const toX=settled.x+settled.scale*45,toY=settled.y+settled.scale*44.86;
  const cx=mix(ax,toX,advance),cy=mix(ay,toY,advance);
  const dst=settled.scale*(1+.36*(1-advance));
  const rect={x:cx-45*dst,y:cy-44.86*dst,scale:dst};
  const city=window.Hill.module;
  if(ms>940 && city) city.entrance(g,rect,clamp((ms-940)/1750));
  const radius=mix(size*(1-.19*press)+spread*spring,settled.scale*7.23,advance);
  if (ms>265 && ms<1060) {
    const wash=g.createRadialGradient(cx,cy,0,cx,cy,size*5.1);
    wash.addColorStop(0,'#ffce63');wash.addColorStop(.67,'#efc37352');wash.addColorStop(1,'#ffce6300');
    g.fillStyle=wash;g.globalAlpha=sstep(265,405,ms)*(1-sstep(437,1060,ms))*.81;
    g.fillRect(cx-size*6,cy-size*6,size*12,size*12);
  }
  rose(cx,cy,radius,.048*near+TAU*(.16*release+.84*sstep(502,2150,ms)),
    1-.455*sstep(1070,2140,ms),1-sstep(1920,2470,ms),press,open);
  for(const m of marks){
    const u=ms>m.delay ? clamp((ms-m.delay)/m.span) : 0;
    const dx=(m.x+m.dir*m.bend*(19+(.8*size/zoom-20)*.1)*press)*zoom;
    const dy=(m.y-m.dir*m.bend*15.8*press)*zoom;
    let x=ax+dx,y=homeY+dy;
    const scale=zoom*(1-sstep(.01,.55,u));
    if(u<.47 && m.ch) {
      const width=cell*scale;
      g.globalAlpha=m.opacity*(1-sstep(.03,.47,u));
      g.drawImage(type,m.slot,0,stride,stride,x-width*.5,y-width*.5,width,width);
      if(!u)continue;
    }
    if(!u){circle(x,y,Math.max(.46,m.r*zoom),m.opacity,ink);continue}
    const swoop=sstep(.02,.81,u),link=sstep(.38,1,u);
    const arc=m.turn*swoop+.08*Math.sin(swoop*TAU);
    const trail=Math.sin(Math.PI*swoop);
    const reach=1-.84*swoop;
    const angle=arc+(m.dir>0?Math.PI:0)+m.filament;
    const px=cx+((dx*Math.cos(arc)-dy*Math.sin(arc))*reach+spread*trail*Math.cos(angle)*1.24);
    const py=cy+((dy*Math.cos(arc)+dx*Math.sin(arc))*reach+spread*trail*Math.sin(angle)*.87);
    let endX=cx,endY=cy,color=m.hue;
    if(m.word && imprint?.length){
      const p=imprint[Math.floor(m.progress*imprint.length)];
      endX=p[0];endY=p[1];color=p[2];
    } else {
      const p=city?.pointOnDrawing(m.progress);
      if(p){endX=rect.x+dst*p[0];endY=rect.y+dst*p[1]}
      else {endX+=radius*Math.sin(TAU*m.progress);endY+=radius*.55*Math.cos(TAU*m.progress)}
    }
    x=mix(px,endX,link);y=mix(py,endY,link);
    const alpha=m.opacity*(m.ch?sstep(.01,.19,u):1)*(1-sstep(m.word?2660:1910,m.word?3020:2630,ms));
    const width=mix(Math.max(.53,m.r*zoom),m.word?clamp(w/1550)*.88+.65:.68,sstep(.02,.59,u));
    circle(x,y,width,alpha,u<.27 ? ink:color);
  }
  g.globalAlpha=1;
}
