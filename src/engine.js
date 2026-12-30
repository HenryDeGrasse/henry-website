// A small subset of the upstream engine, with a responsive stage and a second
// destination for each material mark. Coordinates remain on the original grid.
function setupScene(canvas) {
  const SC=/*SCORE*/, W=1920,H=1080,LOOP=9,TAU=Math.PI*2;
  const dpr=Math.min(2,devicePixelRatio||1);
  const F=SC.figure, LAT=SC.lattice,S=F.scale,P=S*LAT.px,Q=S*LAT.py;
  const grid=F.map.split('\n'),OX=F.cx-F.centerCol*P,OY=(H-grid.length*Q)*.5+F.dy;
  let seed=SC.seed;
  const rnd=()=> (seed=seed*16807%2147483647)/2147483647;
  const sstep=(a,b,x)=>{const p=Math.max(0,Math.min(1,(x-a)/(b-a)));return p*p*(3-2*p)};
  const dots=[];
  grid.forEach((row,j)=>[...row].forEach((ch,i)=>{
    if(ch===' ')return;
    const big=ch==='#'||ch==='@',hi=ch==='@';
    dots.push({i,j,big,hi,x:OX+(i+1)*P,y:OY+(j+.6)*Q+(big?0:LAT.dim_dy*S),
      r:S*(big?LAT.r_big*(hi?1.12:1):LAT.r_dim*F.dimScale)});
    rnd();rnd(); // Retain the two phase draws of the original lattice engine.
  }));
  const g=canvas.getContext('2d',{alpha:false}),make={};
  if(!g)throw new Error('Canvas unavailable');
  /*ORBIT*/
  const layer=make.keystroke(SC.layers[0]);
  let w,h,density,zoom,homeY,orbitScale;
  function measure(){
    w=canvas.clientWidth;h=canvas.clientHeight;
    density=Math.min(dpr,Math.sqrt(4400000/(w*h)));
    canvas.width=Math.round(w*density);canvas.height=Math.round(h*density);
    const ar=w/h;
    zoom=w/W*(ar<1?Math.min(1.43,1+(1-ar)*.81):1);
    homeY=h*.54;
    // Tilt the long axis up on a phone so the spiral fills the available height.
    window.field.portrait=sstep(1.04,.5,ar);
    orbitScale=Math.min(w/W*(1.01+.76*window.field.portrait),h/H*1.01);
    window.field.maxX=w*.478/orbitScale/795;
    window.field.maxY=h*.457/orbitScale/795;
  }
  function paint(t){
    const dusk=sstep(.98,2.2,t)*(1-sstep(.28,.9,window.field.morph));
    window.field.night=dusk>.49;
    g.setTransform(1,0,0,1,0,0);
    g.fillStyle=dusk===0 ? SC.colors.bg :
      'rgb('+Math.round(255-236*dusk)+','+Math.round(245-207*dusk)+','+Math.round(226-151*dusk)+')';
    g.fillRect(0,0,canvas.width,canvas.height);
    const open=sstep(.8,3.8,t);
    const sc=zoom+(orbitScale-zoom)*open;
    const pos=homeY+(h*.5-homeY)*open;
    g.setTransform(sc*density,0,0,sc*density,density*(w*.5-W*.5*sc),density*(pos-H*.5*sc));
    layer.draw(t,t,TAU*t/LOOP);
  }
  return {measure,paint,field:window.field,pixelScale:()=>orbitScale};
}
