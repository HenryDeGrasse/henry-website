// Custom layer for the ascii-art scene engine. Each element has a home cell
// and a permanent place in one of the galaxy's two arms.
make.keystroke = function(o) {
  const midX=W/2, midY=H/2, ink='#163454',paper='#fff8da',rust='#a14329',gold='#ffbd48';
  const {sin,cos,sqrt,pow,abs,min,max,hypot,log,atan2}=Math, pi=Math.PI;
  const clamp=v=>max(0,min(1,v));
  const bell=()=> (rnd()+rnd()+rnd()+rnd()-2)*1.73;
  const field=window.field={x:0,y:0,spin:0,idle:null,morph:0,targets:[],attract:0};
  const marks=[];
  const font='bold '+o.cw*1.6+'px Menlo, "Courier New", monospace';
  for(const [i,j,ch,v] of o.letters) {
    const x=(i+.5)*o.cw-midX,y=(j+.5)*o.cw*1.50-midY;
    marks.push({x,y,ch,r:o.cw*.31,ink:min(.98,.28+.79*(v/255)**.85)});
  }
  for(const d of dots) marks.push({x:d.x-midX,y:d.y-midY,ch:'',r:d.r*(d.big?1.14:1.22),ink:d.hi?1:(d.big?.91:.44)});
  window.markCount=marks.length;
  // Neighbours advance in a loose wave, preserving the tendons in the transition.
  for(const m of marks){
    m.d=hypot(m.x,m.y);m.move=1-sstep(660,960,abs(m.x));m.side=m.x<0?pi:0;
    m.order=m.d+bell()*87;
    m.a=atan2(m.y*(m.x<0?-1:1),abs(m.x));
  }
  marks.sort((a,b)=>a.order-b.order);
  const dust=[],sky=[];
  function makeStar(u,side,fluff) {
    const fil=rnd(), r=.007+.975*(.67*u+.33*u*u);
    const rad=r*(1+bell()*.027);
    const width=.107+.062*r+.43/(1+96*r*r);
    const bridge=fil<.21;
    const lane=bridge ? (rnd()-.5)*4.7 : fil<.32?.52:fil<.41?-.46:0;
    const wiggle=.045*sin(r*26+side)+.032*sin(43*r)+.017*sin(87*r+side);
    const fog=bell()*(bridge?.44:width);
    const theta=.02-4.32*log((rad+.16)/1.16)+wiggle+lane+fog;
    const rad3d=rad*785;
    const spread=(fluff?11:7)+38*Math.exp(-rad*12)+14*r;
    const z=bell()*spread*(bridge?1.65:.72)+r*r*29*sin(theta*2+side);
    const rate=.335+.105/(1+rad*5);
    const light=rnd(),dark=bridge?.57:1;
    const fade=(1-.82*sstep(.76,1.02,r))*dark;
    const hot=rnd()<(fluff?.012:.027)&&rad>.066;
    return {rad:rad3d,theta,z,rate,hot,ph:rnd()*TAU,
      size:fluff?.5+pow(light,2)*1.27:1.12+pow(light,3)*1.83,
      alpha:fade*(fluff?.28+.60*rnd():.7+.3*rnd()),side};
  }
  for(let i=0;i<marks.length;i++){
    const m=marks[i],u=(i+.5)/marks.length;
    m.id=i;m.u=u;m.star=makeStar(u,rnd()<.31?pi-m.side:m.side,false);m.flux=bell();
    m.start=1.02+1.20*m.d/980+rnd()*.29;
    m.span=1.23+.32*rnd()+u*.19;
    m.exit=5.00+1.55*(1-u)+.32*rnd();
    m.back=1.33+.27*rnd();
    m.red=rnd()<.032;m.jitter=rnd()*TAU;
    for(let k=0;k<5;k++) dust.push(makeStar(clamp(u+.016*bell()),rnd()>.5?pi:0,true));
  }
  // A compact stellar bulge and a faint, dispersed disc connect the two arms.
  for(let i=0;i<7850;i++){
    const bulge=i<2700;
    const r=bulge?abs(bell())*42:pow(rnd(),.77)*670;
    const theta=rnd()*TAU;
    const sz=bulge?.84+rnd()**2*1.15:.44+rnd()**3*1.27;
    const gain=bulge?.81:.33;
    dust.push({rad:r,theta,z:bell()*(bulge?18:14),hot:false,side:0,rate:.49,
      alpha:gain*(.35+.65*rnd())*(1-sstep(345,689,r)),size:sz,ph:rnd()*TAU});
  }
  for(let i=0;i<830;i++){
    const a=rnd()*TAU,r=pow(rnd(),.65)*1180;
    sky.push({x:r*cos(a),y:r*sin(a)*.69,a,sz:.65+rnd()**4*1.5,ph:rnd()*TAU,base:rnd()**3});
  }
  const dict=[...new Set(marks.map(m=>m.ch).filter(Boolean))], cell=Math.ceil(o.cw*2.25);
  const ratio=Math.ceil(dpr*2), stride=cell*ratio;
  function letters(hue) {
    const atlas=document.createElement('canvas');
    atlas.width=stride*dict.length;atlas.height=stride;
    const pen=atlas.getContext('2d');pen.scale(ratio,ratio);
    pen.font=font;pen.textAlign='center';pen.fillStyle=hue;
    dict.forEach((ch,i)=>pen.fillText(ch,(i+.5)*cell,cell/2+o.cw*.575));
    return atlas;
  }
  const dayType=letters(ink),nightType=letters(paper);
  for(const m of marks) m.slot=dict.indexOf(m.ch)*stride;
  function glyph(m,x,y,size,a){
    if(a<.018||size<.05)return;
    g.globalAlpha=min(1,a);
    const w=cell*size;
    g.drawImage(field.night?nightType:dayType,m.slot,0,stride,stride,x-w*.5,y-w*.5,w,w);
  }
  function spot(x,y,r,brightness,hue){
    if(brightness<.012||r<.18)return;
    g.fillStyle=hue;g.globalAlpha=min(1,brightness);
    if(r<1.27){const w=r*1.68;g.fillRect(x-w*.5,y-w*.5,w,w);}
    else {g.beginPath();g.arc(x,y,r,0,TAU);g.fill();}
  }
  function cross(x,y,r,alpha,c){
    g.fillStyle=c;g.globalAlpha=min(1,alpha);
    g.beginPath();
    g.moveTo(x,y-r*1.5);g.lineTo(x+r*.14,y-r*.18);g.lineTo(x+r,y);
    g.lineTo(x+r*.14,y+r*.18);g.lineTo(x,y+r*1.5);g.lineTo(x-r*.14,y+r*.18);
    g.lineTo(x-r,y);g.lineTo(x-r*.14,y-r*.18);g.closePath();g.fill();
  }
  return {draw(tt,t,T){
    const ivory=field.night?paper:ink,red=field.night?gold:rust;
    const clock=t+field.spin;
    const rest=field.idle==null?t:field.idle;
    const open=sstep(1,3.6,t)*(1-sstep(5.4,8.1,t));
    const now=clock-4.38;
    const twist=16*Math.tanh(now/16);
    const orbitTime=.335*(now-twist);
    const tilt=.522+.051*sin(now*.92)+.205*field.y;
    const roll=-.247+.035*sin(now*.72)+(.385-.18*field.portrait)*field.x
               -1.07*field.portrait*sstep(1.3,4.22,t);
    // Fit the disc during pointer tilts to preserve the outer arm.
    const fit=Math.min(1,field.maxX/hypot(cos(roll),tilt*sin(roll)),
                             field.maxY/hypot(sin(roll),tilt*cos(roll)));
    const cr=cos(roll),sr=sin(roll),vz=sqrt(1-tilt*tilt);
    const reach=field.attract+(1-field.attract)*sstep(.76,1.14,t);
    const bridge=field.morph, air=1-sstep(.0,.76,bridge);
    g.save();g.translate(midX,midY);
    // Keep the ground dark. A few points drift through the wider field.
    if(air>0)for(const q of sky) {
      const tw=.63+.35*sin(q.ph+rest*TAU/3);
      const a=(.12+.88*open)*q.base*tw*air;
      const x=q.x+5*sin(T+q.ph)+field.x*open*q.sz*35;
      const y=q.y+4*cos(2*T+q.ph)+field.y*open*q.sz*35;
      if(q.sz>1.9&&q.base>.66&&open>.45)cross(x,y,5,a*open,ivory);
      else spot(x,y,q.sz,a,ivory);
    }
    // Fine-grained stellar dust shoots out from the caret, then spirals back.
    if(air>0&&t>1) {
      for(const s of dust) {
        const r=s.rad/785;
        const on=sstep(1.04+.84*r,2.15+1.45*r,t)*(1-sstep(5.77-.56*r,8.22-1.42*r,t));
        if(on<.003)continue;
        const p=s.theta+s.side+(s.rate*twist+orbitTime)+(1-on)*(t<4?-1.85:2.15);
        const X=cos(p)*s.rad*on, Y=sin(p)*s.rad*on;
        const Z=s.z*on, d=7000/(7000-Y*vz-Z*tilt);
        const xx=fit*d*X,yy=fit*d*(tilt*Y-Z*vz);
        const x=cr*xx-sr*yy,y=sr*xx+cr*yy;
        spot(x,y,s.size*d*(s.hot?1.45:1),s.alpha*on*air*(.82+.18*sin(s.ph+clock*3)),s.hot?red:ivory);
      }
    }
    for(const m of marks){
      const s=m.star,enter=sstep(m.start,m.start+m.span,t),exit=0;
      const u=enter;
      const wave=(t-1.05)*795-m.d;
      const pulse=Math.exp(-((wave/80)**2))+.61*Math.exp(-((((8.15-t)*690-m.d)/85)**2));
      const ink=m.ink*(.966+.034*sin(2*rest*TAU/9+m.jitter));
      const dx=m.move*reach*(m.x<0?21:-21),dy=m.move*reach*(m.x<0?-11:10);
      if(u===0){
        if(m.ch)glyph(m,m.x+dx,m.y+dy,1,ink+.33*pulse);
        else spot(m.x+dx,m.y+dy,m.r*(1+.13*pulse),ink+.35*pulse,ivory);
        continue;
      }
      const lift=sin(pi*u), rise=lift*lift;
      const fade=sstep(.07,.59,u), tw=.86+.14*sin(s.ph+clock*3.2);
      const size=s.size*(s.hot?1.32:1), a0=ink+.30*pulse;
      let x,y,d,ang;
      const phi=s.theta+(s.rate*twist+orbitTime);
      {
        const a=m.a+(phi+(s.side===m.side?0:pi)-m.a)*u+.105*lift*m.flux;
        const r=(m.d*(1-u)+s.rad*u)*(1-.33*rise);
        const ax=r*cos(a+m.side),ay=r*sin(a+m.side),h=s.z*u+rise*(55*m.flux+36*sin(3*a+m.jitter));
        const ct=1+(tilt-1)*u,sv=sqrt(1-ct*ct);
        d=7000/(7000-ay*sv-h*ct);
        const k=1+u*(fit-1),bx=ax*d*k,by=(ay*ct-h*sv)*d*k;
        const ca=cos(roll*u),sa=sin(roll*u);
        x=bx*ca-by*sa+(1-u)*dx;y=bx*sa+by*ca+(1-u)*dy;ang=a+m.side+roll*u;
      }
      if(bridge>0 && field.targets.length) {
        // Retarget the orbiting marks to the live type, using a delayed
        // sweep so the left side of the heading settles first.
        const dest=field.targets[m.id];
        const launch=dest.delay;
        const p=sstep(launch,.78+launch,bridge);
        const bend=sin(pi*p);
        const turn=.76*bend;
        const startX=cos(turn)*x-sin(turn)*y;
        const startY=sin(turn)*x+cos(turn)*y;
        const xx=startX*(1-p)+dest.x*p+bend*m.flux*32;
        const yy=startY*(1-p)+dest.y*p+bend*(m.flux*47+44*sin(m.jitter));
        const r=size*d*(1-p)+field.dotRadius*p;
        const lum=(1-p)*s.alpha*tw+p*.99;
        if(!s.hot && bend>.05) {
          spot(xx+(startX-dest.x)*bend*.011,yy+(startY-dest.y)*bend*.011,r*.74,.3*bend,ivory);
        }
        spot(xx,yy,r,lum,(p<.83?s.hot:dest.warm)?red:ivory);
        continue;
      }
      const warm=(m.red&&lift>.2)||s.hot&&u>.57;
      const alpha=(1-fade)*a0+fade*s.alpha*tw;
      if(m.ch&&fade<1)glyph(m,x,y,1-.53*fade,(1-fade)*a0);
      if(!m.ch||fade>.006){
        const radius=m.r*(1-fade)+size*d*fade;
        if(warm&&lift>.26) {
          const v=pi*.5+ang;
          const len=rise*(13+13*abs(m.flux));
          for(let j=1;j<=6;j++)spot(x-len*cos(v)*j/6,y-len*sin(v)*j/6,
            radius*(1-j/8),alpha*(1-j/7)*.93,red);
        }
        if (m.ch && m.u>.21 && s.ph<.45 && fade>.96 && !warm) glyph(m,x,y,.79*d,alpha*.82);
        else if(s.size>2.926&&fade>.96)cross(x,y,radius*2.85,alpha,warm?red:ivory);
        else spot(x,y,radius,alpha*(m.ch?fade:1),warm?red:ivory);
      }
    }
    const cursor=(1-sstep(.93,1.20,t))+sstep(7.85,8.26,t);
    if(cursor>.001&&t>0){
      g.fillStyle=red;g.globalAlpha=cursor*(.18+.82*sstep(-.78,.13,cos(TAU*rest)));
      g.fillRect(-8*cursor,-18*cursor,16*cursor,36*cursor);
    }
    const ignition=Math.exp(-(((t-1.24)/.16)**2));
    if(ignition>.01)cross(0,0,32*ignition,ignition,red);
    g.restore();
  }};
};
