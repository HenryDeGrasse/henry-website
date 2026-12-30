// Opening plate based on 0xSero's ASCII lattice. Preserve each original
// character and stipple as an individual mark until it reaches the city.
function setupScene(canvas) {
  const SC=/*SCORE*/, W=1920,H=1080,TAU=Math.PI*2;
  const F=SC.figure, LAT=SC.lattice,S=F.scale,P=S*LAT.px,Q=S*LAT.py;
  const grid=F.map.split('\n'),OX=F.cx-F.centerCol*P,OY=(H-grid.length*Q)*.5+F.dy;
  let seed=SC.seed;
  const rnd=()=> (seed=seed*16807%2147483647)/2147483647;
  const clamp=v=>Math.min(1,Math.max(0,v));
  const sstep=(a,b,x)=>{const p=clamp((x-a)/(b-a));return p*p*(3-2*p)};
  const mix=(a,b,t)=>a+(b-a)*t;
  const dots=[];
  grid.forEach((row,j)=>[...row].forEach((ch,i)=>{
    if(ch===' ')return;
    const big=ch==='#'||ch==='@',hi=ch==='@';
    dots.push({big,hi,x:OX+(i+1)*P,y:OY+(j+.6)*Q+(big?0:LAT.dim_dy*S),
      r:S*(big?LAT.r_big*(hi?1.12:1):LAT.r_dim*F.dimScale)});
  }));
  const g=canvas.getContext('2d',{alpha:false});
  if(!g)throw new Error('Canvas unavailable');
  let w,h,density,zoom,homeY,finalBox,imprint;
  /*MARKS*/
  function measure(){
    w=canvas.clientWidth;h=canvas.clientHeight;
    density=Math.min(2.25,devicePixelRatio||1,Math.sqrt(4400000/(w*h)));
    canvas.width=Math.round(w*density);canvas.height=Math.round(h*density);
    const ar=w/h;
    zoom=w/W*(ar<1?Math.min(1.43,1+(1-ar)*.81):1);
    homeY=h*.54;
  }
  function aim(){
    const work=document.getElementById('work');
    const shift=work.getBoundingClientRect().top-(parseFloat(getComputedStyle(work).scrollMarginTop)||0);
    const r=document.querySelector('.painting').getBoundingClientRect();
    const scale=Math.min(r.width/90,r.height/58.5);
    finalBox={x:r.left+(r.width-90*scale)/2,y:r.top-shift+(r.height-58.5*scale)/2,scale};
    imprint=heading(document.getElementById('work-title'),shift);
  }
  function paint(ms=0,near=0){
    g.setTransform(density,0,0,density,0,0);
    g.globalAlpha=1;
    g.fillStyle=SC.colors.bg;
    g.fillRect(0,0,w+1,h+1);
    drawMarks(ms,near);
  }
  return {measure,paint,aim};
}
