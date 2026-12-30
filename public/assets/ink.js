// Meridian Hill. One projection shared by the entrance, walk and zoom viewer.
// Distances are metres on the sheet, as in tools/ink/meridian.blood.
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const save = !!navigator.connection?.saveData;
const art = '/assets/art/';
const clamp = (v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth = t=>t*t*(3-2*t);
const mix = (a,b,t)=>a+(b-a)*t;
const names = {hill:'Meridian Hill', library:'The Library', observatory:'The Observatory',
  garden:'The Garden', dusk:'Meridian Hill at dusk'};
const plates = {
  hill:['Meridian Hill','Bridges lead from a compass rose to the Library, the Observatory and the Garden.'],
  library:['The Library of Two Lights','A giant book turns a page between a sun and a moon. Two quills write at opposite desks.'],
  observatory:['The Meridian Clock','A sun and moon turn above a train of brass gears. Two observers watch the sky.'],
  garden:['The Water Garden','A mill wheel turns over a pond. Two players roll a three and a one by a maple tree.']
};
const links = {library:'#research',observatory:'#engineering',garden:'#garden'};
const bounds={key:'hill',x:0,y:0,w:90,h:58.5};
const sheet=[
  {key:'library',x:.3,y:19.3,w:38.5,h:34.8},
  {key:'observatory',x:25.5,y:.2,w:39,h:31.6},
  {key:'garden',x:51.9,y:20.5,w:37.8,h:33.2}
];
const square={key:'piazza',x:26.4,y:29,w:37.2,h:31.6};
const places={hill:bounds,dusk:bounds,...Object.fromEntries(sheet.map(s=>[s.key,s]))};
const positions={research:'library',engineering:'observatory',garden:'garden',about:'dusk'};
const pick=(x,y)=>{
  if (Math.abs(x-45)<17 && y>0 && y<32-Math.abs(x-45)*.42) return sheet[1];
  return [sheet[0],sheet[2]].find(s=>x>=s.x && x<s.x+s.w && y>=s.y && y<s.y+s.h);
};
const tempo=12/1000;
let held=motion.matches || save;
let clock=0, last=0, ticking=0, modal=null, street=null;
let drawing, linework, targets=[], cityLight;
const cast=new Map(), images=new Map(), jobs=new Map();
function requestFrame() {
  if (!ticking && !document.hidden) ticking=requestAnimationFrame(frame);
}
function invalidate() {
  street?.refresh();
  modal?.refresh();
  requestFrame();
}
function picture(key) {
  if (!jobs.has(key)) {
    const pic=new Image();
    pic.decoding='async';
    pic.src=art+'city-'+key+'.webp';
    jobs.set(key,pic.decode().then(()=>{images.set(key,pic);invalidate();return pic}).catch(()=>{
      if (key!== 'still') picture('still');
    }));
  }
  return images.get(key);
}
function engraving() {
  if (!drawing) drawing=import('/assets/art/city.js').then(({default:data})=>{
    cityLight=data.lamps;
    linework=data.pens.map(path=>new Path2D(path));
    // A fingertip mark comes to rest on a real point of a drawn contour.
    for (const path of data.pens) {
      const pts=path.match(/-?\d+/g)||[];
      for (let i=0;i<pts.length;i+=2) targets.push([Number(pts[i])/60,Number(pts[i+1])/60]);
    }
    invalidate();
  }).catch(()=>{drawing=null});
}
function actorSet(key) {
  if (cast.has(key)) return cast.get(key);
  const group={};
  cast.set(key,group);
  const load=(size)=>{
    const pic=new Image();
    pic.decoding='async';
    pic.src=art+key+'-'+size+'.webp';
    return pic.decode().then(()=>pic);
  };
  group.detail=()=>{
    group.full ||= load('cast').then(pic=>{group.large=pic;invalidate()}).catch(()=>{});
  };
  group.ready=Promise.all([import(art+key+'.js'),load('small')]).then(([source,small])=>{
    const {boxes,actors,origin,scale}=source.default;
    const people=actors.map(([mote,seq,spin])=>({mote,seq,spin,i:0,d:0}));
    group.paint=(ctx,tick,full,motes)=>{
      const atlas=full && group.large || small;
      const factor=atlas===small ? 1/3 : 1;
      const beat=Math.floor(tick);
      ctx.save();
      ctx.translate(...origin);
      ctx.scale(1/90,1/90);
      for (const a of people) {
        a.i=beat*5%a.seq.length;
        a.d=a.seq[a.i+4];
      }
      people.sort((a,b)=>b.d-a.d);
      for (let pass=1;pass>=0;pass--) {
        for (const {mote,seq,i,spin} of people) {
          const id=seq[i+pass];
          if (id<0 || (mote && !motes)) continue;
          const [sx,sy,w,h,x,y]=boxes[id];
          if (spin) {
            ctx.save();
            ctx.translate(spin[0],spin[1]);
            ctx.rotate(tick*(Math.PI*2/spin[2]));
            ctx.translate(-spin[0],-spin[1]);
          }
          ctx.drawImage(atlas,sx*factor,sy*factor,w*factor,h*factor,
            (seq[i+2]+x)/8,(seq[i+3]+y)/8,w/scale,h/scale);
          if (spin) ctx.restore();
        }
      }
      ctx.restore();
    };
    invalidate();
  }).catch(()=>{picture('still')});
  return group;
}
function awaken() {
  engraving();
  picture(800);
  const load=()=>{for (const s of [...sheet,square]) actorSet(s.key)};
  if (images.has(800)) load(); else jobs.get(800).then(load);
}
export function prepare() {
  if (held) picture('still'); else awaken();
}
export function pointOnDrawing(fraction) {
  return targets[Math.floor(fraction*targets.length)];
}
function sketch(ctx,amount,scale) {
  if (!linework || amount<=0 || amount>=1) return;
  ctx.save();
  ctx.scale(1/60,1/60);
  ctx.lineCap=ctx.lineJoin='round';
  ctx.strokeStyle='#342d38';
  ctx.lineWidth=clamp(59/scale,1.5,8.3);
  ctx.globalAlpha*=.77*clamp((1-amount)*3.4);
  const count=clamp(amount*1.53)*linework.length;
  for(let i=0;i<count;i++) {
    const a=ctx.globalAlpha;
    ctx.globalAlpha*=clamp(count-i);
    ctx.stroke(linework[i]);
    ctx.globalAlpha=a;
  }
  ctx.restore();
}
function backdrop(ctx,scale,x,y,boxW,boxH,detail,dusk=0) {
  // Keep the proof on paper until a sharper rendering is actually decoded.
  const preview=images.get(2700)||images.get(1620)||images.get(800);
  const page=preview||images.get('still');
  if (!page) return false;
  ctx.drawImage(page,0,0,90,58.5);
  let ready=true;
  if (detail && (detail!==true || scale>32)) {
    for(let i=0;i<3;i++) {
      if (i*30>x+boxW || (i+1)*30<x) continue;
      const strip=picture('detail-'+i);
      if (!strip) {ready=false; continue}
      const start=Math.max(0,i*30-.2);
      ctx.save();
      ctx.beginPath(); ctx.rect(i*30,0,30,58.5); ctx.clip();
      ctx.drawImage(strip,start,0,strip.naturalWidth/60,58.5);
      ctx.restore();
    }
  }
  if (dusk>0 && images.has('dusk')) {
    ctx.save();
    ctx.globalAlpha*=dusk;
    ctx.drawImage(images.get('dusk'),0,0,90,58.5);
    ctx.restore();
  }
  return ready;
}
function life(ctx,scale,x,y,w,h,detail,dusk=0) {
  let ready=true;
  ctx.save();
  ctx.globalAlpha*=1-.29*dusk;
  for (const s of [...sheet,square]) {
    if (s.x>x+w+1 || s.y>y+h+1 || s.x+s.w<x-1 || s.y+s.h<y-1) continue;
    const people=cast.get(s.key);
    if (!people?.paint) {ready=false;continue}
    if ((detail===s.key || (detail===true && scale>21)) && !people.large) {
      people.detail(); ready=false;
    }
    people.paint(ctx,clock*tempo,true,scale>=12);
  }
  ctx.restore();
  if (dusk>0 && cityLight) {
    ctx.save();
    for (let i=0;i<cityLight.length;i++) {
      const [cx,cy,power]=cityLight[i];
      const r=clamp(Math.sqrt(power)*1.59,.69,2.36);
      const glow=ctx.createRadialGradient(cx,cy,0,cx,cy,r);
      glow.addColorStop(0,'#fff4a3');
      glow.addColorStop(.13,'#ffc562ba');
      glow.addColorStop(.5,'#ffaf4c49');
      glow.addColorStop(1,'#f49d4300');
      ctx.globalAlpha=dusk*(.86+.13*Math.sin(clock*.003+i*3.63));
      ctx.fillStyle=glow;
      ctx.fillRect(cx-r,cy-r,r*2,r*2);
    }
    ctx.restore();
  }
  return ready;
}
export function entrance(ctx,box,progress) {
  // The caller draws in CSS pixels and supplies the same transform as the
  // sticky view. The masonry is inked first, then washed and brought to life.
  const {x,y,scale}=box;
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(scale,scale);
  const wet=smooth(clamp((progress-.32)/.58));
  ctx.globalAlpha=wet;
  backdrop(ctx,scale,0,0,90,58.5,false);
  ctx.globalAlpha=1;
  sketch(ctx,progress,scale);
  if (progress>.61) {
    ctx.globalAlpha=smooth(clamp((progress-.61)/.36));
    life(ctx,scale,0,0,90,58.5,false);
  }
  ctx.restore();
}
function frame(now) {
  ticking=0;
  if(document.hidden) return;
  const dt=Math.max(0,now-last);
  if (dt<(modal || street?.moving ? 1000/62 : 1000/29) && !held) {requestFrame();return}
  if(!held) clock+=Math.min(dt,100);
  last=now;
  if (modal ? modal.draw(now) : street?.draw(now,dt)) requestFrame();
}
document.addEventListener('visibilitychange',()=>{ last=performance.now(); requestFrame() });
function updateControls() {
  for(const b of document.querySelectorAll('.stillness')) {
    b.classList.toggle('paused',held);
    b.setAttribute('aria-label',b.title=held?'Play animation':'Pause animation');
  }
}
function pause(value) {
  held=value;
  if (held) modal?.settle();
  else awaken();
  last=performance.now();
  updateControls();
  invalidate();
}
motion.addEventListener('change',e=>pause(e.matches));


// Zoom stays inside an explicit dialog. The regular page never handles wheel,
// pinch or vertical swipes. Each pose is a crop of the very same drawing.
function pose(key,width,height) {
  const s=places[key];
  const fit=Math.min(width/s.w,height/s.h);
  // On a wide, short stage keep some streets in frame beside the landmark.
  const scale=s===bounds ? fit : fit*1.08;
  return {x:s.x+s.w/2,y:s.y+s.h/2,scale,dusk:key==='dusk'?1:0};
}
function course(from,to,t) {
  const curve=Math.sin(t*Math.PI);
  const two=from.scale>to.scale*.7 && to.scale>from.scale*.7;
  return {x:mix(from.x,to.x,t), y:mix(from.y,to.y,t)+(two?2.2:4.4)*curve,
          scale:mix(from.scale,to.scale,t)*(1-(two?.19:.11)*curve), dusk:mix(from.dusk,to.dusk,t)};
}
function walk(plate) {
  const box=plate.querySelector('.painting');
  const ctrl=plate.querySelector('.stillness');
  const expand=plate.querySelector('.expand');
  const area=plate.querySelector('.landmark');
  const tag=plate.querySelector('.place');
  const markers=plate.querySelector('.markers');
  const bg=box.querySelector('.pigment'), fg=box.querySelector('.actors');
  const base=bg.getContext('2d'),ctx=fg.getContext('2d');
  const stops=Array.from(document.querySelectorAll('.walk > section'));
  const book=document.querySelector('#research .volume:not([hidden])');
  const game=document.querySelector('#garden .actions a[href="/play/"]');
  const pins=Array.from(markers.querySelectorAll('.pin'));
  const locations={research:[10,23],engineering:[55,4.7],garden:[78.1,23.2]};
  const available=['library','observatory','garden'].filter(k=>document.getElementById(links[k].slice(1)));
  const features={library:[19.54,35.37,9.2,6.1], observatory:[45,9.1,12.2,12.2], garden:[70.45,38.79,15.3,9.1]};
  let width,height,dpr,current,goal,here,dirty=true,visible=false;
  let change=0,started=false,staticOnly=held,reading=false;

  function choose(key) {
    if (current===key) return;
    current=key;
    plate.dataset.view=key;
    tag.textContent=names[key];
    expand.setAttribute('aria-label','Explore '+names[key]);
    markers.hidden=key!=='hill';
    area.hidden=!features[key];
    const action=key==='library' && book ? 'Open book' :
      key==='garden' && game ? 'Play Backgammon' : 'Look closer';
    area.dataset.action=action;
    area.setAttribute('aria-label',action);
    if (key==='dusk' && !staticOnly) picture('dusk');
    if (key!=='hill' && key!=='dusk' && width*dpr>640 && !staticOnly) picture(2700);
    window.Meridian?.district(key);
  }
  function layout() {
    const r=box.getBoundingClientRect();
    width=r.width; height=r.height;
    if (width<1 || height<1) return;
    dpr=Math.min(2.25,devicePixelRatio,Math.sqrt(3200000/(width*height)));
    for (const c of [bg,fg]) {
      c.width=Math.round(width*dpr); c.height=Math.round(height*dpr);
    }
    const overview=pose('hill',width,height);
    for (const pin of pins) {
      const pt=locations[pin.hash.slice(1)];
      if (!pt) {pin.hidden=true;continue}
      pin.style.left=(width*.5+(pt[0]-45)*overview.scale)+'px';
      pin.style.top=(height*.5+(pt[1]-29.25)*overview.scale)+'px';
    }
    dirty=true;
    read(true);
  }
  function read(snap=false) {
    if (!width || !height) return;
    // The overview has a dedicated small print for the opening animation.
    // Defer the larger sheets until the walk is actually in view.
    if (visible && width*dpr>850 && !staticOnly && !jobs.has(2700)) picture(1620);
    const roof=parseFloat(getComputedStyle(stops[1]).scrollMarginTop)||0;
    const band=Math.max(120,innerHeight-roof);
    let key='hill',next='hill',amount=0;
    for (const section of stops.slice(1)) {
      const top=section.getBoundingClientRect().top;
      const stage=positions[section.id];
      if (top>roof+band*.89) break;
      if (top<roof+band*.05) {key=stage;next=stage;continue}
      next=stage;
      amount=smooth(clamp((roof+band*.89-top)/(band*.84)));
      break;
    }
    if (scrollY+innerHeight>=document.documentElement.scrollHeight-2) key=next='dusk';
    goal=key===next ? pose(key,width,height) : course(pose(key,width,height),pose(next,width,height),amount);
    const leading=amount>.51?next:key;
    choose(leading);
    if (held) goal=pose(leading,width,height);
    if (snap || !here || held || !visible) here={...goal};
    moving();
  }
  function moving() {
    controller.moving=dirty=true;
    requestFrame();
  }
  function travel() {
    if (change) return;
    change=requestAnimationFrame(()=>{
      change=0;
      if (visible) read();
    });
  }
  function draw(now,dt) {
    if (!visible || !here || reading) return false;
    if (held && !dirty) return false;
    const ease=held ? 1 : 1-Math.exp(-clamp(dt,8,55)/112);
    let distance=0;
    for (const k of ['x','y','scale','dusk']) {
      const diff=goal[k]-here[k];
      distance+=Math.abs(diff)*(k==='dusk'?30:1);
      if (Math.abs(diff)>.0001) here[k]+=diff*ease;
    }
    controller.moving=!held && distance>.003;
    if (distance>0) dirty=true;
    if (!controller.moving) here={...goal};
    const {x,y,scale,dusk}=here;
    const rate=scale*dpr;
    const bx=width/2-x*scale,by=height/2-y*scale;
    const args=[rate,-bx/scale,-by/scale,width/scale,height/scale,false,dusk];
    if (dirty) {
      base.resetTransform();
      base.clearRect(0,0,bg.width,bg.height);
      base.setTransform(rate,0,0,rate,bx*dpr,by*dpr);
      base.imageSmoothingQuality=controller.moving?'medium':'high';
      backdrop(base,...args);
      if (features[current]) {
        area.classList.toggle('resting',distance<.18 && Math.abs(here.x-pose(current,width,height).x)<1);
        const [u,v,w,h]=features[current];
        area.style.left=bx+u*scale+'px'; area.style.top=by+v*scale+'px';
        area.style.width=w*scale+'px'; area.style.height=h*scale+'px';
      }
      plate.style.setProperty('--approach',String(clamp((scale/pose('hill',width,height).scale-1)*2.5)));
      plate.style.setProperty('--night',String(dusk));
      dirty=false;
    }
    ctx.resetTransform();
    ctx.clearRect(0,0,fg.width,fg.height);
    ctx.setTransform(rate,0,0,rate,bx*dpr,by*dpr);
    const alive=staticOnly || life(ctx,...args);
    const done=alive && (images.has('still')||images.has(800));
    if (done!==started) {
      started=done;
      box.setAttribute('aria-busy',String(!done));
    }
    return !held;
  }
  function inspect() {
    explore(expand,current==='dusk'?'hill':current);
  }
  function activate() {
    if (current==='library' && book) window.Meridian.read(book,area);
    else if (current==='garden' && game) game.click();
    else inspect();
  }
  area.addEventListener('click',activate);
  box.addEventListener('click',e=>{
    if (e.target.closest('a,button')) return;
    if (here && current==='hill') {
      const r=box.getBoundingClientRect();
      const hit=pick(here.x+(e.clientX-r.left-width/2)/here.scale,here.y+(e.clientY-r.top-height/2)/here.scale);
      if (hit && available.includes(hit.key)) {location.hash=links[hit.key];return}
    }
    inspect();
  });
  ctrl.hidden=expand.hidden=false;
  ctrl.addEventListener('click',()=>pause(!held));
  expand.addEventListener('click',inspect);
  updateControls();
  const view=new IntersectionObserver(entries=>{
    visible=entries[0].isIntersecting;
    if (visible) {read(true);last=performance.now()}
  });
  view.observe(plate);
  const resize=new ResizeObserver(layout);
  resize.observe(box);
  resize.observe(document.querySelector('.walk'));
  addEventListener('resize',layout);
  addEventListener('scroll',travel,{passive:true});
  document.addEventListener('meridian-reading',e=>{
    reading=e.detail;
    if (!reading) {dirty=true;requestFrame()}
  });
  const controller={draw,moving:false, refresh(){
    if (staticOnly && (!held || modal)) {
      staticOnly=false;
      awaken();
      layout();
    }
    dirty=true;
    if (visible && held) read(true);
  }};
  layout();
  return controller;
}
export function mount(plate) {
  if (street) return;
  prepare();
  street=walk(plate);
  plate.classList.add('ready');
  requestFrame();
}

const circle = '<svg viewBox="0 0 20 20" aria-hidden="true"><path class="pause-icon" d="M5 3h3.5v14H5zm6.5 0H15v14h-3.5z"/><path class="play-icon" d="M5 2.5 17 10 5 17.5Z"/></svg>';
let viewer;

function makeViewer() {
  const v=document.createElement('dialog');
  v.id='folio';
  v.setAttribute('aria-label','Explore Meridian Hill');
  v.innerHTML='<div class="folio-head">'+
    '<h2>Meridian <em>Hill</em></h2><nav aria-label="Focus the drawing">'+
    '<button data-focus="hill">All</button><button data-focus="library">Library</button>'+
    '<button data-focus="observatory">Observatory</button><button data-focus="garden">Garden</button></nav>'+
    '<button class="dismiss" aria-label="Close drawing" autofocus><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5 19 19 M19 5 5 19"/></svg></button></div>'+
    '<div class="field" tabindex="0" role="group" aria-label="Drawing. Drag or use arrow keys to move. Use plus and minus to zoom, zero to fit, Escape to close.">'+
    '<canvas class="paper" aria-hidden="true"></canvas><canvas class="live" aria-hidden="true"></canvas>'+
    '<span class="plate-name" aria-hidden="true"></span><span class="plate-tip" aria-hidden="true"></span></div>'+
    '<div class="folio-tools"><div class="motion-tools"><button class="stillness">'+circle+'</button>'+
    '<button class="redraw" aria-label="Draw again" title="Draw again"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3v6h6M5 9a8 8 0 1 1-.3 5"/></svg><span>Draw again</span></button></div>'+
    '<div class="magnify"><button class="minus" aria-label="Zoom out">−</button><button class="fit" aria-label="Fit drawing" title="Fit drawing">Fit</button>'+
    '<button class="plus" aria-label="Zoom in">+</button></div>'+
    '<a class="visit" href="#work">View work</a></div>';
  document.body.append(v);
  return v;
}

function explore(source,start) {
  if (modal) return;
  const dialog = viewer ||= makeViewer();
  const $ = q=>dialog.querySelector(q);
  const field = $('.field');
  const bg = $('.paper');
  const fg = $('.live');
  const base = bg.getContext('2d');
  const ctx = fg.getContext('2d');
  const pointers = new Map();
  const release = new AbortController();
  const listen = (node,name,cb,opts={}) => node.addEventListener(name,cb,{...opts,signal:release.signal});
  let width=1,height=1,dpr=1,cx,cy,scale,min,max,current,frame,dirty=true,again=null,gesture=false;
  let saved=null,paperReady=false;
  const invalidate=()=>{dirty=true;requestFrame()};
  awaken();
  picture(1620);
  function limit() {
    scale=clamp(scale,min,max);
    const bx=Math.min(width*.45/scale,frame.w/2);
    const by=Math.min(height*.45/scale,frame.h/2);
    cx=frame.x+clamp(cx-frame.x,bx,frame.w-bx);
    cy=frame.y+clamp(cy-frame.y,by,frame.h-by);
    dialog.classList.toggle('zoomed',scale>min*1.02);
    invalidate();
  }
  function measure() {
    min=Math.min(width/frame.w,height/frame.h)*(current==='hill'?.97:1.045);
    max=Math.max(min*4,Math.min(168,Math.max(width,height)*.177));
  }
  function focus(key) {
    current=key;
    field.setAttribute('aria-busy','true');
    frame=places[key] || bounds;
    cx=frame.x+frame.w/2;
    cy=frame.y+frame.h/2;
    measure();
    scale=min;
    window.Meridian?.district(key);
    dialog.setAttribute('aria-label','Explore '+names[key]);
    $('.plate-name').textContent=plates[key][0];
    const touch=matchMedia('(pointer: coarse)').matches;
    $('.plate-tip').textContent=key==='hill' ? 'Choose a room to look closer' :
      (touch?'Tap or pinch to zoom':'Click or scroll to zoom')+' · Drag to move';
    field.setAttribute('aria-label',plates[key][1]+' Drag or use arrow keys to move. Use plus and minus to zoom, zero to fit, Escape to close.');
    for(const b of dialog.querySelectorAll('button[data-focus]')) {
      b.setAttribute('aria-pressed',String(b.dataset.focus===key));
    }
    const l=$('.visit');
    const id=links[key];
    l.href=(id && document.getElementById(id.slice(1)))?id:'#work';
    l.textContent=({'#research':'Research','#engineering':'Engineering','#garden':'Backgammon','#work':'View work'})[l.hash]+' ↗';
    limit();
  }
  function layout() {
    const b=field.getBoundingClientRect();
    if (!b.width || !b.height) return;
    width=b.width;
    height=b.height;
    dpr=Math.min(2,devicePixelRatio,Math.sqrt(4500000/(width*height)));
    for (const canvas of [bg,fg]) {
      canvas.width=Math.round(width*dpr);
      canvas.height=Math.round(height*dpr);
    }
    const old=min;
    if (current && old) {
      measure();
      scale*=min/old;
      limit();
    } else focus(start);
  }
  function zoom(by,x=width/2,y=height/2) {
    const next=clamp(scale*by,min,max);
    cx+=(x-width/2)*(1/scale-1/next);
    cy+=(y-height/2)*(1/scale-1/next);
    scale=next;
    limit();
  }
  function point(e) {
    const rect=field.getBoundingClientRect();
    return [e.clientX-rect.left,e.clientY-rect.top];
  }
  function fingers() {
    const [a,b]=[...pointers.values()];
    if (!a || !b) return null;
    return [(a[0]+b[0])/2,(a[1]+b[1])/2,Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]))];
  }
  function draw(now) {
    const reset=again!==null;
    const amt=reset ? clamp((now-again)/2450,0,1) : 1;
    if (reset && amt===1) again=null;
    const refresh=dirty;
    dirty=false;
    const rate=scale*dpr;
    const x=cx-width*.5/scale,y=cy-height*.5/scale;
    const detail=current==='hill' ? scale>min*1.08 : current;
    const args=[rate,x,y,width/scale,height/scale,detail];
    const xf=[rate,0,0,rate,-x*rate,-y*rate];
    if (refresh) {
      base.resetTransform();
      base.clearRect(0,0,bg.width,bg.height);
      base.setTransform(...xf);
      base.imageSmoothingQuality='high';
      paperReady=backdrop(base,...args);
    }
    ctx.resetTransform();
    ctx.clearRect(0,0,fg.width,fg.height);
    ctx.setTransform(...xf);
    bg.style.opacity=String(clamp((amt-.29)/.54));
    if (amt<1) sketch(ctx,amt,rate);
    ctx.globalAlpha=clamp((amt-.51)/.45);
    const alive=life(ctx,...args);
    ctx.globalAlpha=1;
    if (refresh) field.setAttribute('aria-busy',String(!alive || !paperReady));
    return !held || again!==null;
  }
  const exit=()=>{
    if (modal?.draw!==draw) return;
    modal=null;
    release.abort();
    watch.disconnect();
    for (const c of [bg,fg]) c.width=c.height=1;
    source.focus({preventScroll:true});
    street.refresh();
    requestFrame();
  };
  const watch=new ResizeObserver(layout);
  modal={draw,refresh:invalidate,settle:()=>{again=null}};
  updateControls();
  dialog.showModal();
  street.refresh();
  listen(dialog,'close',exit);
  listen($('.dismiss'),'click',()=>dialog.close());
  listen($('.visit'),'click',()=>{dialog.close();exit()});
  listen($('.stillness'),'click',()=>pause(!held));
  listen($('.redraw'),'click',()=>{again=motion.matches?null:performance.now();window.Meridian?.cue('library',.09);invalidate()});
  for(const b of dialog.querySelectorAll('button[data-focus]')) listen(b,'click',()=>focus(b.dataset.focus));
  listen($('.minus'),'click',()=>zoom(1/1.45));
  listen($('.plus'),'click',()=>zoom(1.45));
  listen($('.fit'),'click',()=>focus(current));
  listen(dialog,'keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey) return;
    switch (e.key) {
      case '=':case '+': zoom(1.35);break;
      case '-':zoom(1/1.35);break;
      case '0':focus(current);break;
      case 'ArrowLeft':cx-=74/scale;break;
      case 'ArrowRight':cx+=74/scale;break;
      case 'ArrowUp':cy-=74/scale;break;
      case 'ArrowDown':cy+=74/scale;break;
      default:return;
    }
    e.preventDefault();
    limit();
  });
  listen(field,'wheel',e=>{
    e.preventDefault();
    const speed=e.deltaMode?-.09:(e.ctrlKey?-.011:-.0021);
    zoom(Math.exp(clamp(e.deltaY*speed,-.6,.6)),...point(e));
  },{passive:false});
  listen(field,'pointerdown',e=>{
    if(e.button!==0 || pointers.size>=2) return;
    const pos=point(e);
    pointers.set(e.pointerId,pos);
    field.setPointerCapture(e.pointerId);
    if(pointers.size===1) {gesture=false; saved=pos}
    else gesture=true;
    field.classList.add('grabbing');
  });
  listen(field,'pointermove',e=>{
    const prev=pointers.get(e.pointerId);
    if(!prev) return;
    const old=fingers();
    const pos=point(e);
    pointers.set(e.pointerId,pos);
    const next=fingers();
    if(Math.hypot(pos[0]-saved[0],pos[1]-saved[1])>5) gesture=true;
    if(old && next)zoom(next[2]/old[2],old[0],old[1]);
    cx-=((next||pos)[0]-(old||prev)[0])/scale;
    cy-=((next||pos)[1]-(old||prev)[1])/scale;
    limit();
  });
  const up=e=>{
    if(!pointers.delete(e.pointerId))return;
    if(!pointers.size) field.classList.remove('grabbing');
    if(gesture || e.type!=='pointerup')return;
    const [x,y]=point(e);
    const u=cx+(x-width/2)/scale,v=cy+(y-height/2)/scale;
    const hit=current==='hill' && pick(u,v);
    if(hit && scale<=min*1.55)focus(hit.key);
    else if(scale>max*.9)focus(current);
    else zoom(1.72,x,y);
  };
  for(const event of ['pointerup','pointercancel','lostpointercapture']) listen(field,event,up);
  layout();
  watch.observe(field);
  invalidate();
  field.focus({preventScroll:true});
}
