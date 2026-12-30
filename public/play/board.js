// The canvas and the accessible, tappable point buttons share one camera.
// Coordinates are in board units. Y is height. Positive Z faces the player.
import {BAR, OFF, HUMAN, COMPUTER} from './rules.js';

const holder = document.getElementById('gameboard');
const cv = document.getElementById('drawing');
const layer = document.createElement('canvas');
const quiet = matchMedia('(prefers-reduced-motion:reduce)');
const tau = Math.PI * 2;
const W = 1056;
let H, zoom, ox, oy, c, s, d, g, compact;
let camera, lastKey, scene, motion, cameraFrame, redraw, dragging;

function pixel(x,y,z) {
  const q = d / (d - y*c - z*s);
  return [ox + zoom*x*q, oy + zoom*(z*c - y*s)*q];
}

function projectButton(button, x, z0, z1, halfWidth) {
  const corners = [
    pixel(x-halfWidth,.14,z0),pixel(x+halfWidth,.14,z0),
    pixel(x+halfWidth,.14,z1),pixel(x-halfWidth,.14,z1),
  ];
  const xs = corners.map(([x])=>x), ys = corners.map(([,y])=>y);
  const left = Math.min(...xs), top = Math.min(...ys);
  const w = Math.max(...xs)-left, h = Math.max(...ys)-top;
  const path = corners.map(([u,v])=>((u-left)/w*100)+'% '+((v-top)/h*100)+'%');
  Object.assign(button.style,{
    left:left/W*100+'%', top:top/H*100+'%', width:w/W*100+'%', height:h/H*100+'%',
    clipPath:'polygon('+path.join(',')+')'
  });
}

// Reuse the inlaid wood surface while a checker is moving. Only a resize
// or camera movement invalidates the background and projected hit areas.
function setup() {
  const width=holder.clientWidth, height=holder.clientHeight;
  const ratio=Math.min(2.5, Math.max(window.devicePixelRatio||1,1.5));
  const w=Math.round(width*ratio), h=Math.round(height*ratio);
  const key = [camera,w,h].join(':');
  if (lastKey !== key) {
    lastKey=key;
    H=W*height/width;
    compact=width<550;
    if (cv.width!==w || cv.height!==h) {
      cv.width=layer.width=w;
      cv.height=layer.height=h;
    }
    c=Math.cos(camera*Math.PI/180);
    s=Math.sin(camera*Math.PI/180);
    d=19.5/Math.max(.00001,s);
    zoom=1; ox=0; oy=0;
    const left=pixel(-6.88,.27,5.22)[0];
    const back=pixel(0,.27,-5.22)[1], front=pixel(0,-.49,5.22)[1];
    const margin = compact ? 18 : 38;
    zoom=Math.min((W-margin)/(-2*left),(H-margin)/(front-back));
    ox=W/2;
    oy=H/2-(back+front)*zoom/2-4;
    g=layer.getContext('2d');
    g.setTransform(w/W,0,0,h/H,0,0);
    g.clearRect(0,0,W,H);
    g.lineJoin='round'; g.lineCap='round';
    wood();
    for (const button of holder.querySelectorAll('.point')) {
      const p=Number(button.dataset.point), a=side(p);
      projectButton(button,col(p),a*.18,a*5.17,.5);
    }
    projectButton(document.getElementById('bar'),0,.15,4.74,.35);
    projectButton(document.getElementById('their-bar'),0,-.15,-4.74,.35);
  }
  g=cv.getContext('2d');
  g.setTransform(w/W,0,0,h/H,0,0);
  g.clearRect(0,0,W,H);
  g.lineJoin='round'; g.lineCap='round';
  g.drawImage(layer,0,0,W,H);
}

function shape(points,fill,ink,w=1,close=true) {
  g.beginPath();
  points.forEach((p,i)=>i?g.lineTo(...p):g.moveTo(...p));
  if(close)g.closePath();
  if(fill){g.fillStyle=fill;g.fill()}
  if(ink){g.lineWidth=w;g.strokeStyle=ink;g.stroke()}
}
const poly=(coords,fill,ink,w)=>shape(coords.map(p=>pixel(...p)),fill,ink,w);
const quad=(x0,z0,x1,z1,y,fill,ink,w)=>poly([[x0,y,z0],[x1,y,z0],[x1,y,z1],[x0,y,z1]],fill,ink,w);
function stroke(points,color,w){shape(points.map(p=>pixel(...p)),null,color,w,false)}
function grad(p,q,stops){
  const a=g.createLinearGradient(...p,...q);
  stops.forEach((color,i)=>a.addColorStop(i/(stops.length-1),color));return a
}
function radial(p,r,colors) {
  const a=g.createRadialGradient(...p,.2,...p,r);
  colors.forEach((color,i)=>a.addColorStop(i/(colors.length-1),color));return a
}
function circle(x,y,z,r,n=40,start=0,end=tau) {
  return Array.from({length:n+1},(_,i)=>{
    const a=start+(end-start)*i/n;
    return pixel(x+r*Math.cos(a),y,z+r*Math.sin(a))
  });
}
function rosette(x,y,z,r,color) {
  const pts=Array.from({length:16},(_,i)=>{
    const a=tau*i/16, b=(i%2===1?.22:i%4===0?1:.74)*r;
    return pixel(x+b*Math.cos(a),y,z+b*Math.sin(a))
  });
  shape(pts,color)
}
const col=p=>{const n=p>12?25-p:p;return (n<=6?1:-1)*((n<=6?6-n:n-7)+.84)};
const side=p=>p<=12?1:-1;

function label(text,x,y,z,color,size) {
  const a=pixel(x,y,z),u=pixel(x+.5,y,z)[0]-a[0];
  g.fillStyle=color;g.font='600 '+Math.round(size*u*2)+'px Georgia,serif';
  g.textAlign='center';g.textBaseline='middle';g.fillText(text,a[0],a[1]+.5);
}
function wood(){
  const brown='#482514', gold='#daac64', light='#f8d89a';
  g.save();
  g.shadowColor='#50220766';g.shadowBlur=26*cv.width/W;g.shadowOffsetY=10*cv.height/H;
  quad(-6.81,-5.16,6.81,5.16,-.48,'#552c1b');g.restore();
  poly([[-6.86,-.43,5.21],[6.86,-.43,5.21],[6.86,.24,5.21],[-6.86,.24,5.21]],
    grad(pixel(0,.24,5.21),pixel(0,-.43,5.21),['#aa6031','#5c2818','#77391e','#37170f']),brown,1.5);
  for(const h of [-.30,.08]) stroke([[-6.85,h,5.214],[6.85,h,5.214]],'#ca8848',1);
  const walnut=grad(pixel(-7,0,-4),pixel(7,0,4),['#65351d','#a6592c','#7a3819','#a35a2e','#602e1b']);
  quad(-6.86,-5.21,6.86,5.21,.24,walnut,brown,2);
  quad(-6.77,-5.12,6.77,5.12,.24,null,gold,1.7);
  quad(-6.42,-4.75,6.42,4.75,.24,null,gold,1);
  quad(-6.34,-4.68,6.34,4.68,.24,'#3c2015','#3a1c0f',2);
  for(const a of [-1,1]){
    const f=grad(pixel(-5,0,-4),pixel(4,0,4),['#d5ac70','#fbe4ba','#ebc98e','#fae6bd','#ddb373']);
    quad(a*.34,-4.68,a*6.34,4.68,0,f,brown,1.7);
    const outer=a*6.34,inner=a*.34;
    poly([[outer,.24,-4.68],[outer,.24,4.68],[outer,0,4.68],[outer,0,-4.68]],'#643618',brown,.8);
    poly([[inner,.24,-4.68],[inner,.24,4.68],[inner,0,4.68],[inner,0,-4.68]],'#4b2417',brown,.8);
    poly([[inner,.24,-4.68],[outer,.24,-4.68],[outer,0,-4.68],[inner,0,-4.68]],'#4d2515',brown,.8)
  }
  for(let p=1;p<=24;p++) {
    const x=col(p),a=side(p),z=4.65*a;
    const tile=p%2===0?'#1c4760':'#b2482f';
    poly([[x-.475,0,z],[x+.475,0,z],[x,0,a*.78]],tile,brown,.9);
    poly([[x-.41,0,z],[x+.41,0,z],[x,0,a*1.02]],null,'#e7b571',1.1);
    rosette(x,0,a*.57,.075,'#975123');
    label(String(p),x,.245,a*4.925,'#fff4d9',compact ? .37 : .294)
  }
  // Thin irregular grain follows the inlaid playing field.
  for(let i=0;i<115;i++){
    const z=-4.56+i*.079;
    const pts=[];
    for(let j=0;j<=38;j++)pts.push([-6.27+j*.33,.002,z+.022*Math.sin(j*.47+i/7)+.008*Math.sin(j*.91+i/31)]);
    stroke(pts,i%3?'#74351613':'#fff0c827',.75+i%4*.18)
  }
  quad(-.34,-4.68,.34,4.68,.24,walnut,brown,1.5);
  quad(-.255,-4.58,.255,4.58,.25,null,gold,1.2);
  for(const z of [-3.92,-2.03,2.03,3.92])rosette(0,.255,z,.16,light);
  for(const a of [-1,1]){
    for(const z of [-4.91,4.91])rosette(6.59*a,.26,z,.18,light);
    for(const z of [-4.1,-2.8,2.8,4.1])rosette(6.60*a,.26,z,.11,gold);
    if(camera>1){
      const x=a*4.78;
      poly([[x-.32,.15,5.225],[x+.32,.15,5.225],[x+.32,-.37,5.225],[x-.32,-.37,5.225]],gold,brown,1);
      stroke([[x-.16,-.1,5.23],[x+.16,-.1,5.23]],brown,1.4)
    }
  }
  shape(circle(0,.257,0,.235),null,light,1.2);
  rosette(0,.26,0,.24,light)
}
function stone(x,z,h,ivory,focus,r=.397){
  const top=h+.184;
  const base=ivory?'#714325':'#06152c', line=ivory?'#c08a48':'#c98742';
  const glow=ivory?['#fffef0','#fff2ce','#eac083','#a56d36']:['#47799b','#1e436c','#132d51','#091c32'];
  shape(circle(x+.035,.008,z+.048,r+.029),h>.01?'#31190936':'#35170b52');
  const edge=grad(pixel(x-r,top,z),pixel(x+r,top,z),ivory?['#916038','#ffe5af','#b97735','#704328']:['#102745','#354c72','#0b1833','#040f1d']);
  shape([...circle(x,h,z,r,23,0,Math.PI),...circle(x,top,z,r,23,Math.PI,0)],edge,base,1.1);
  shape(circle(x,top,z,r),radial(pixel(x-.125,top,z-.18),zoom*.67,glow),base,1.6);
  shape(circle(x,top,z,r*.87),null,ivory?'#fff9dd':'#8195a4',1.2);
  shape(circle(x,top,z,r*.74),null,line,1.05);
  rosette(x,top,z,r*.38,ivory?'#ba8747':'#e5b368');
  if(focus)shape(circle(x,top+.004,z,r*1.08),null,'#fff397',3.8);
}

const faces = [[],[5],[1,9],[1,5,9],[1,3,7,9],[1,3,5,7,9],[1,3,4,6,7,9]];
// The orientation table gives the front and right faces for each top face.
const neighbors = [[0,0],[2,3],[6,3],[2,6],[2,1],[1,3],[2,4]];
function die(x,n,rot,used) {
  const z=.19, m=Math.cos(rot), l=Math.sin(rot), r=.335;
  const P=(dx,y,dz)=>pixel(x+dx*m-dz*l,y,z+dx*l+dz*m);
  const dark='#59331e', ink='#122f50';
  const box=(a,b,c,d)=>[P(a,0,b),P(c,0,d),P(c,.67,d),P(a,.67,b)];
  const square=(h,dx=0,dz=0)=>[P(dx-r,h,dz-r),P(dx+r,h,dz-r),P(dx+r,h,dz+r),P(dx-r,h,dz+r)];
  function pips(value, plane) {
    for (const slot of faces[value]) {
      const a=((slot-1)%3-1)*.174, b=(Math.floor((slot-1)/3)-1)*.174;
      const points=[];
      const rad=value===1?.081:.055;
      for(let t=0;t<tau;t+=.37) points.push(plane(a+rad*Math.cos(t),b+rad*Math.sin(t)));
      shape(points,ink);
    }
  }
  g.save();
  if(used) g.globalAlpha=.5;
  shape(square(0,.085,.12),'#4c29194f');
  const [front,right]=neighbors[n];
  for(const a of [-r,r]) {
    shape(box(a,-r,a,r),'#bc8c4f',dark,1);
    pips(right && a<0 ? 7-right : right, (u,v)=>P(a,r-v,u));
  }
  shape(box(-r,r,r,r),'#e6c58b',dark,1.5);
  pips(front,(u,v)=>P(u,r-v,r));
  shape(square(.67),grad(P(-r,.67,-r),P(r,.67,r),['#fffef4','#ffedc4']),dark,1.6);
  if (n) pips(n,(u,v)=>P(u,.671,v));
  else rosette(x,.68,z,.247,'#965625');
  g.restore();
}

function locationOf(sideIndex, position, index) {
  const layerIndex = Math.min(4, Math.max(0,index));
  if (position===BAR) return {x:0,z:(sideIndex===HUMAN?1:-1)*(4.06-.73*layerIndex),height:.25,r:.302};
  if (position===OFF) return {x:6.91,z:sideIndex===HUMAN?4:-4,height:.34,r:.24};
  const p=sideIndex===HUMAN?position:BAR-position;
  return {x:col(p),z:side(p)*(4.21-.815*layerIndex),height:0,r:.397};
}

function medallion({x,z,height,r}, count, active) {
  const y=height+.195;
  const radius=count>5?r*.85:r*.652;
  shape(circle(x,y,z,radius),active?'#006452':'#fff1c5',active?'#fff3b0':'#623414',1.75);
  if (count>5) label(String(count),x,y,z,active?'#fffce2':'#462612',.39);
  else rosette(x,y,z,r*.5,'#fff5bc');
}

function drawPosition(flights) {
  const {board, sources, targets, selected, dice, actions} = scene;
  const pieces=[];
  const hidden = (side,point)=>flights.some(f=>f.side===side && f.to===point) ||
    (side===HUMAN && dragging?.source===point);
  for (const seat of [HUMAN, COMPUTER]) {
    for (let position=1; position<=BAR; position++) {
      const count=board[seat][position] - Number(hidden(seat,position));
      for (let k=0; k<Math.min(count,5); k++) {
        pieces.push({...locationOf(seat,position,k),seat,position,count,top:k===Math.min(count,5)-1});
      }
    }
  }
  for (const p of targets) {
    if (!p) continue;
    const x=col(p), a=side(p);
    poly([[x-.49,.005,a*4.62],[x+.49,.005,a*4.62],[x,.005,a*.72]],
        '#ffeb789f','#fff4b0',2.6);
  }
  const spent = actions.map(a=>a.die);
  for (let i=0; i<2; i++) {
    const available = dice[i] || 0;
    const used = spent.indexOf(available);
    if(used>=0) spent.splice(used,1);
    die(i===0?2.79:3.87, available, i===0?-.16:.15, used>=0);
  }
  pieces.sort((a,b)=>a.z-b.z);
  for (const item of pieces) {
    const {x,z,height,r,seat,position,count,top}=item;
    const own=seat===HUMAN;
    const focus=own && position===selected;
    const show=own && sources.includes(position) && selected===null;
    stone(x,z,height,own,focus,r);
    if (top && (show || count>5)) medallion(item,count,show);
  }
  for (const p of targets) {
    if (!p) continue;
    const occupied=board[HUMAN][p];
    const spot=locationOf(HUMAN,p,occupied);
    // A landing star on a blot still leaves its blue rim visible.
    if (board[COMPUTER][BAR-p] || occupied>=5) {
      medallion(spot,occupied,true);
    } else {
      shape(circle(spot.x,.04,spot.z,.395),'#005e4f','#fff7c6',2.8);
      rosette(spot.x,.05,spot.z,.285,'#fff7c6');
    }
  }
  for (const {x,z,height,r,side} of flights) stone(x,z,height,side===HUMAN,false,r);
  if (dragging) {
    // Invert the camera on the picked-up checker's plane so it stays under
    // the pointer even over the far edge of the angled board.
    const rect=cv.getBoundingClientRect(), y=.58;
    const a=((dragging.x-rect.left)*W/rect.width-ox)/zoom;
    const b=((dragging.y-rect.top)*H/rect.height-oy)/zoom;
    const z=(b*(d-y*c)+d*y*s)/(d*c+b*s);
    const x=a*(d-y*c-z*s)/d;
    stone(x,z,y-.184,true,true);
  }
}

function paint(flights=[]) {
  if (!scene || !holder.clientWidth || !holder.clientHeight) return;
  setup();
  drawPosition(flights);
}

function trajectory(seat,from,to,before,after) {
  const a=locationOf(seat,from,before[seat][from]-1);
  const b=locationOf(seat,to,after[seat][to]-1);
  return t=>{
    const f=key=>a[key]+(b[key]-a[key])*t;
    return {side:seat,to,x:f('x'),z:f('z'),r:f('r'),height:f('height')+.95*Math.sin(t*Math.PI)};
  };
}

function transition(duration,run) {
  const start=performance.now();
  function tick(now) {
    const q=Math.max(0,Math.min(1,(now-start)/duration));
    if (q<1) run(q*q*(3-2*q),requestAnimationFrame(tick));
    else run(1,0);
  }
  tick(start);
}

export function display(position, move) {
  cancelAnimationFrame(motion);
  scene=position;
  if (!move || quiet.matches) return paint();
  const {side,step,before}=move, {from,to}=step;
  const paths=[trajectory(side,from,to,before,position.board)];
  if (to && before[1-side][BAR-to]) {
    paths.push(trajectory(1-side,BAR-to,BAR,before,position.board));
  }
  transition(240,(q,id)=>{
    motion=id;
    paint(q===1?[]:paths.map(f=>f(q)));
  });
}

export function view(angled,immediate=false) {
  cancelAnimationFrame(motion);
  cancelAnimationFrame(cameraFrame);
  const previous=camera, next=angled?35:0;
  if (immediate || previous===undefined || previous===next || quiet.matches) {
    camera=next;
    paint();
    return;
  }
  transition(265,(q,id)=>{
    cameraFrame=id;
    camera=previous+(next-previous)*q;
    paint();
  });
}

export function drag(item) {
  cancelAnimationFrame(motion);
  dragging=item;
  cancelAnimationFrame(redraw);
  if (item) redraw=requestAnimationFrame(()=>paint());
  else paint();
}

const observer=new ResizeObserver(()=>{
  cancelAnimationFrame(redraw);
  redraw=requestAnimationFrame(()=>paint());
});
observer.observe(holder);
