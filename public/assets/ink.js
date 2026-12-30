// Meridian Hill · Playback of the original Blood drawings in tools/ink.
// All geometry, pose lighting, occlusion, pigment and hatching are compiled
// offline. The points below are in the 90 dots/metre drawing coordinate system.
const paper = new Map();
const layers = new Set();
const waiting = new Map();
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const names = {hill:'Meridian Hill',library:'The Library',observatory:'The Observatory',garden:'The Garden'};
const plates = {
  hill: ['Three rooms on the hill', 'A library and water garden sit below a clock tower.'],
  library: ['The Library of Two Lights', 'A giant book turns a page between a sun and a moon. Two quills write at opposite desks.'],
  observatory: ['The Meridian Clock', 'A sun and moon turn above a train of brass gears. Two observers watch the sky.'],
  garden: ['The Water Garden', 'A mill wheel turns over a pond. Two players roll a three and a one by a maple tree.']
};
const links = {library:'#research',observatory:'#engineering',garden:'#garden'};
const tempo = 12 / 1000;
const clamp = (n,a,b) => Math.max(a,Math.min(b,n));
let held = motion.matches || !!navigator.connection?.saveData;
let clock = 0, last = 0, ticking = 0, modal = null;
const drawingTime = 1350;

function image(url) {
  const pic = new Image();
  pic.decoding = 'async';
  pic.src = url;
  return pic.decode().then(()=>pic);
}

function roomFor(tile) {
  const key = tile.dataset.room;
  if (paper.has(key)) return paper.get(key);
  const room = {key, tile, urls:tile.dataset.srcset.split(', ').map(c=>c.split(' ')[0])};
  room.ready = Promise.all([import(tile.dataset.src), image(tile.dataset.cast)]).then(([source,small]) => {
    Object.assign(room,source.default,{small});
    room.lines = room.pens.map(path=>new Path2D(path));
    // Frames with a higher depth come first. Shadows go on the floor.
    room.cast = room.actors.map(([mote,seq,spin]) => ({mote,seq,spin,i:0,d:0}));
    room.paint = (ctx, tick, detail, motes) => {
      const sheet = detail && room.large || small;
      const ratio = sheet===small ? 1/3 : 1;
      const beat = Math.floor(tick);
      for (const a of room.cast) {
        a.i = beat*5 % a.seq.length;
        a.d = a.seq[a.i+4];
      }
      room.cast.sort((a,b)=>b.d-a.d);
      for (let pass=1; pass>=0; pass--) {
        for (const {mote,seq,i,spin} of room.cast) {
          const id = seq[i+pass];
          if (id<0 || (mote && !motes)) continue;
          const [sx,sy,w,h,x,y] = room.boxes[id];
          if (spin) {
            ctx.save();
            ctx.translate(spin[0],spin[1]);
            ctx.rotate(tick*(Math.PI*2/spin[2]));
            ctx.translate(-spin[0],-spin[1]);
          }
          ctx.drawImage(sheet,sx*ratio,sy*ratio,w*ratio,h*ratio,
            (seq[i+2]+x)/8,(seq[i+3]+y)/8,w/room.scale,h/room.scale);
          if (spin) ctx.restore();
        }
      }
    };
    return room;
  });
  paper.set(key,room);
  return room;
}

// The first pass retraces a selection of the actual pen contours. Leave the
// page usable throughout. The finished ink has many more lines than this pass.
function sketch(ctx,room,amount) {
  ctx.save();
  ctx.strokeStyle = '#573b29';
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.lineWidth = 3.4;
  const end = Math.round(24*clamp(amount*1.55,0,1));
  ctx.globalAlpha = .79*clamp((1-amount)*2.3,0,1);
  for(let i=0;i<end;i++) ctx.stroke(room.lines[i]);
  ctx.restore();
}

function drawingLayer(node,room,drawIn) {
  const canvas = document.createElement('canvas');
  const base = node.querySelector('img');
  const ctx = canvas.getContext('2d');
  const layer = {node,base,room,canvas,ctx,visible:false,started:drawIn ? null : -drawingTime};
  if (drawIn) base.style.opacity = '0';
  node.append(canvas);
  const resize = () => {
    const width = Math.max(1,Math.min(1580,Math.round(node.clientWidth * Math.min(2.5,devicePixelRatio))));
    const height = Math.round(width*room.h/room.w);
    if (width!==canvas.width || height!==canvas.height) {
      canvas.width = width;
      canvas.height = height;
      layer.dirty = true;
      requestFrame();
    }
  };
  new ResizeObserver(resize).observe(node);
  resize();
  layers.add(layer);
  visibility.observe(node);
}

const visibility = new IntersectionObserver(changes=>{
  for (const e of changes) {
    for (const layer of layers) if (layer.node===e.target) {
      // Give a visitor scrolling by hand a chance to see the first stroke.
      layer.visible = e.isIntersecting && (layer.started!==null || e.intersectionRatio>=.12);
      layer.dirty = true;
    }
  }
  requestFrame();
}, {threshold:[0, .12]});

function draw(layer,now) {
  const {room,canvas,ctx,base} = layer;
  if (held && !layer.dirty) return;
  layer.dirty = false;
  if (layer.started===null) layer.started = now;
  const amt = held ? 1 : Math.min(1,(now-layer.started)/drawingTime);
  const pigment = clamp((amt-.22)/.58,0,1);
  ctx.setTransform(canvas.width/room.w,0,0,canvas.height/room.h,0,0);
  ctx.clearRect(0,0,room.w,room.h);
  if (amt<1 || !layer.finished) {
    base.style.opacity = String(pigment);
    if (amt<1) sketch(ctx,room,amt);
    else layer.finished = true;
  }
  if (amt>.46) {
    ctx.globalAlpha = clamp((amt-.46)/.45,0,1);
    room.paint(ctx,clock*tempo,false,canvas.width>=340);
    ctx.globalAlpha = 1;
  }
}

function requestFrame() {
  if (!ticking && !document.hidden) ticking=requestAnimationFrame(tick);
}
function tick(now) {
  ticking = 0;
  const dt = now-last;
  if (document.hidden) return;
  if (dt < (modal ? 1000/55 : 1000/26) && !held) { requestFrame(); return; }
  if (!held) clock += Math.min(dt,110);
  last=now;
  let active = false;
  if (modal) {
    active = modal.draw(now);
  } else {
    for (const layer of layers) if (layer.visible) {
      draw(layer,now);
      active ||= !held;
    }
  }
  if (active) requestFrame();
}

document.addEventListener('visibilitychange',()=>{last=performance.now(); requestFrame()});
function updateControls() {
  for (const b of document.querySelectorAll('.stillness')) {
    b.classList.toggle('paused',held);
    b.setAttribute('aria-label', b.title = held ? 'Play animation' : 'Pause animation');
  }
}
function pause(value) {
  held = value;
  if (held) modal?.settle();
  last = performance.now();
  if (!held) {
    for (const start of waiting.values()) start();
    waiting.clear();
  }
  for (const l of layers) {
    l.dirty = true;
    l.started = -drawingTime;
  }
  updateControls();
  requestFrame();
}
motion.addEventListener('change',e=>pause(e.matches));


// Inspect the sheet without taking over ordinary page scrolling. On the page
// only native links and buttons handle input. A pinch inside the open drawing
// uses its local coordinates so the point between the fingers stays put.
const sheet = [
  ['observatory',1874,-40,3351,3132],
  ['library',-78,1969,3521,2844],
  ['garden',3657,2031,3521,2745]
].map(([key,x,y,w,h])=>({key,x,y,w,h:h*w/3348}));
const bounds = {key:'hill',x:0,y:0,w:7100,h:4790};
// The rear platform reaches down between its neighbours. Give the clock
// priority on that diamond even if a transparent corner sits above it.
function pick(x,y) {
  const top = sheet[0];
  const dx = Math.abs((x-top.x)/top.w-.5);
  const dy = (y-top.y)/top.h;
  if (dx<.48 && dy>=0 && dy<.93-dx*.76) return top;
  return sheet.slice(1).find(s=>x>=s.x && x<s.x+s.w && y>=s.y && y<s.y+s.h);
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
  let saved=null;
  const scenes = sheet.map(place=>{
    const tile=document.querySelector('.hill [data-room="'+place.key+'"]');
    return {...place,tile};
  });
  const invalidate=()=>{
    dirty=true;
    requestFrame();
  };
  function fetchLayer(room,high) {
    const dest=high?'fine':'preview';
    if (!room[dest]) {
      room[dest+'Loading'] ||= image(room.urls[high?2:0]).then(pic=>room[dest]=pic);
      room[dest+'Loading'].then(invalidate);
    }
    if(high && !room.large) {
      room.largeLoading ||= image(room.tile.dataset.full).then(pic=>room.large=pic);
      room.largeLoading.then(invalidate);
    }
  }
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
    max=Math.max(min*3.5,Math.min(1.35,Math.max(width,height)*.0018));
  }
  function focus(key) {
    current=key;
    field.setAttribute('aria-busy','true');
    frame=scenes.find(t=>t.key===key)||bounds;
    cx=frame.x+frame.w/2;
    cy=frame.y+frame.h/2;
    measure();
    scale=min;
    for (const s of scenes) if (key==='hill'||key===s.key) {
      s.room=roomFor(s.tile);
      if (!s.room.preview) fetchLayer(s.room,false);
      s.room.ready.then(invalidate);
    }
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
    let complete=true;
    if (refresh) {
      base.resetTransform();
      base.clearRect(0,0,bg.width,bg.height);
      base.imageSmoothingQuality='high';
    }
    ctx.resetTransform();
    ctx.clearRect(0,0,fg.width,fg.height);
    bg.style.opacity = String(clamp((amt-.29)/.54,0,1));
    for(const s of scenes) {
      if(current!=='hill' && s.key!==current) continue;
      const x=(width/2+(s.x-cx)*scale)*dpr;
      const y=(height/2+(s.y-cy)*scale)*dpr;
      const w=s.w*rate, h=s.h*rate;
      if(x>=fg.width || y>=fg.height || x+w<=0 || y+h<=0)continue;
      const r=s.room;
      const detail=current===s.key || (w>1060 && scale>min*1.12);
      if (refresh) {
        if (detail) fetchLayer(r,true);
        const page = r.fine || r.preview;
        if (page) base.drawImage(page,x,y,w,h);
      }
      if (!r.paint || !(r.preview || r.fine) || (detail && !(r.fine && r.large))) complete=false;
      if (!r.paint) continue;
      ctx.setTransform(w/r.w,0,0,h/r.h,x,y);
      if (amt<1) sketch(ctx,r,amt);
      ctx.globalAlpha=clamp((amt-.55)/.45,0,1);
      r.paint(ctx,clock*tempo,true,w>=340);
      ctx.globalAlpha=1;
    }
    if (refresh) field.setAttribute('aria-busy',String(!complete));
    return !held || again!==null;
  }
  const exit=()=>{
    if (modal?.draw!==draw) return;
    modal=null;
    release.abort();
    watch.disconnect();
    for (const c of [bg,fg]) c.width=c.height=1;
    source.focus({preventScroll:true});
    for (const l of layers) l.dirty=true;
    requestFrame();
  };
  const watch=new ResizeObserver(layout);
  modal={draw,settle:()=>{again=null}};
  updateControls();
  dialog.showModal();
  listen(dialog,'close',exit);
  listen($('.dismiss'),'click',()=>dialog.close());
  listen($('.visit'),'click',()=>{dialog.close();exit()});
  listen($('.stillness'),'click',()=>pause(!held));
  listen($('.redraw'),'click',()=>{again=performance.now();invalidate()});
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

export function mount(slot,still) {
  const plate = slot.closest('.plate');
  const expand = plate.querySelector('.expand');
  const control = plate.querySelector('.stillness');
  const tiles = [...slot.querySelectorAll('.tile')];
  expand.hidden=control.hidden=false;
  updateControls();
  control.addEventListener('click',()=>pause(!held));
  expand.addEventListener('click',()=>explore(expand,plate.dataset.view));
  for(const node of tiles) {
    node.addEventListener('click',e=>{
      const p=slot.getBoundingClientRect();
      const target=plate.dataset.view==='hill' && pick((e.clientX-p.x)*bounds.w/p.width,(e.clientY-p.y)*bounds.h/p.height);
      explore(expand,target?.key || node.dataset.room);
    });
    // With reduced motion or Save-Data the complete first pose is enough.
    // Fetch the rig only if the reader explicitly asks to play or inspect it.
    const start=async()=>{
      const room=roomFor(node);
      const cover=node.querySelector('img');
      const background=still ? image(room.urls[node.clientWidth*devicePixelRatio>595 ? 1 : 0]) : cover.decode().then(()=>cover);
      const [,base]=await Promise.all([room.ready,background]);
      if(still) {
        base.alt='';
        cover.replaceWith(base);
      }
      if (!room.preview || room.preview.naturalWidth<base.naturalWidth) room.preview=base;
      const drawIn=!still && !held && getComputedStyle(base).opacity==='0';
      drawingLayer(node,room,drawIn);
      node.classList.add('alive');
    };
    if(still && held) {
      node.classList.add('alive');
      waiting.set(node,start);
    } else start();
  }
}
