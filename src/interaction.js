(() => {
  'use strict';
  const $=s=>document.querySelector(s);
  const body=document.body,work=$('#work'),title=$('#work-title');
  const canvas=$('#art'),enter=$('#enter'),dlg=$('#detail'),sheet=$('#sheet');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const clamp=x=>Math.max(0,Math.min(1,x));
  // Without JavaScript, these are plain in-page links to the project notes.
  if(typeof dlg.showModal==='function'){
    body.classList.add('js-dialog');
    const stash=$('.cases');
    let lastLink=null;
    for (const link of document.querySelectorAll('[data-detail]')) {
      link.setAttribute('aria-haspopup','dialog');
      link.addEventListener('click',e=>{
        if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
        const note=document.getElementById(link.dataset.detail);
        if(!note)return;
        e.preventDefault(); lastLink=link;
        sheet.append(note);
        dlg.setAttribute('aria-labelledby',note.getAttribute('aria-labelledby'));
        dlg.showModal();dlg.scrollTop=0;
      });
    }
    // A copied credits fragment should also work on a fresh visit.
    const fromFragment=()=>{
      if(dlg.open||!location.hash)return;
      const source=Array.from(document.querySelectorAll('[data-detail]'))
        .find(a=>a.getAttribute('href')===location.hash);
      if(source){scrollTo({top:0,behavior:'instant'});source.click()}
    };
    addEventListener('hashchange',fromFragment);
    fromFragment();
    dlg.addEventListener('close',()=>{
      if(dlg.open)return;
      if(sheet.firstElementChild)stash.append(sheet.firstElementChild);
      if(lastLink&&location.hash===lastLink.getAttribute('href')){
        history.replaceState(null,'',lastLink.classList.contains('credit')?'#home':'#work');
      }
      // Native focus restoration happens before the queued close event.
      // Never pull focus back if the visitor already moved to another control.
      if(lastLink&&(document.activeElement===body||document.activeElement===dlg)){
        lastLink.focus({preventScroll:true});
      }
    });
    dlg.addEventListener('click',e=>{
      const r=dlg.getBoundingClientRect();
      if(e.target===dlg&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dlg.close();
    });
    dlg.addEventListener('keydown',e=>{
      // Confine page-size scrolling to the credits, even on a short screen.
      if(e.code==='Space'&&!e.target.closest('button')&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
        e.preventDefault();
        dlg.scrollBy(0,dlg.clientHeight*(e.shiftKey?-.85:.85));
      }
    });
  }

  function header(){body.classList.toggle('below',scrollY>35)}
  header();
  addEventListener('scroll',header,{passive:true});
  let scene;
  try{
    scene=setupScene(canvas);scene.measure();scene.paint(0);
    body.classList.add('lit');
  }catch(error){console.warn('Static artwork selected.',error);return}

  const f=scene.field,point={x:0,y:0};
  const down=new Set();
  let active=false,landing=false,raf=0,started=0,last=0,closing=0;
  let hoverFrame=0,near=0,holdTimer=0,clearTimer=0,resizeFrame=0;
  const approach=1630,pause=240,resolve=1000;

  function destinations(){
    // Measure both live font runs and their baselines. Text may have
    // different metrics on phones or after the browser changes text size.
    const rect=title.getBoundingClientRect(),box=work.getBoundingClientRect();
    const dim=canvas.getBoundingClientRect(),sc=scene.pixelScale();
    const c=document.createElement('canvas'),k=c.getContext('2d',{willReadFrequently:true});
    const oversample=2;
    c.width=Math.ceil((rect.width+28)*oversample);
    c.height=Math.ceil((rect.height+18)*oversample);
    k.scale(oversample,oversample);k.fillStyle='#fff';k.textBaseline='alphabetic';
    for(const run of title.querySelectorAll('span,em')) {
      const st=getComputedStyle(run);
      const baseline=run.querySelector('.baseline').getBoundingClientRect().top;
      const box=run.getBoundingClientRect();
      k.fillStyle=run.tagName==='EM'?'#f00':'#00f';
      k.font=st.fontStyle+' '+st.fontWeight+' '+st.fontSize+' '+st.fontFamily;
      if('letterSpacing' in k)k.letterSpacing=st.letterSpacing;
      k.fillText(run.textContent,box.left-rect.left+14,baseline-rect.top+8);
    }
    const mask=k.getImageData(0,0,c.width,c.height).data,ink=[];
    for(let i=3;i<mask.length;i+=4)if(mask[i]>105)ink.push((i-3)/4);
    if(!ink.length)throw new Error('Empty type mask');
    const n=window.markCount;
    f.dotRadius=Math.max(.45,.69*Math.sqrt(ink.length/n)/oversample/sc);
    f.targets=Array.from({length:n},(_,i)=>{
      // A low-discrepancy sequence spreads neighbouring stars across the word.
      const h=(i*.6180339887498949+.2189)%1,idx=ink[Math.floor(ink.length*h)];
      const x=(idx%c.width+.5)/oversample+rect.left-14-dim.width/2;
      const y=(Math.floor(idx/c.width)+.5)/oversample+rect.top-box.top-8-dim.height/2;
      const delay=.143*clamp(.5+x/(.6*dim.width))+.065*((i*.754877666)%1);
      return {x:x/sc,y:y/sc,delay,warm:mask[idx*4]>128};
    });
  }
  function clear(){
    cancelAnimationFrame(raf); cancelAnimationFrame(hoverFrame);
    clearTimeout(holdTimer); clearTimeout(clearTimer);down.clear();
    active=landing=false;near=f.attract=point.x=point.y=f.x=f.y=f.spin=f.morph=0;
    body.classList.remove('flying','landing','night');
    scene.measure();scene.paint(0);
  }
  function navigateToWork(){
    if(location.hash!=='#work')location.hash='work';
    work.scrollIntoView({block:'start',behavior:'instant'});
    title.focus({preventScroll:true});header();
  }
  function skip(){
    clear();navigateToWork();
  }
  function land(){
    landing=true;down.clear();body.classList.add('landing');
    navigateToWork();
    clearTimer=setTimeout(clear,610);
  }
  function run(ms){
    if(!active||landing)return;
    const time=ms-started,dt=Math.min(110,Math.max(0,ms-last));last=ms;
    const ease=1-Math.exp(-dt*.005);
    f.x+=ease*(point.x-f.x);f.y+=ease*(point.y-f.y);
    const u=clamp(time/approach);
    const t=.79+3.69*(u+u*u-u*u*u);
    f.spin=Math.max(0,time-approach)*.001;
    if(!closing&&time>approach+pause&&!down.size)closing=ms;
    f.morph=closing?clamp((ms-closing)/resolve):0;
    scene.paint(t);
    body.classList.toggle('night',f.night);
    if(f.morph===1){land();return}
    raf=requestAnimationFrame(run);
  }
  function begin(key) {
    if(dlg.open||landing)return;
    if(reduce.matches||(!active&&scrollY>8)){skip();return}
    if(key!=null)down.add(key);
    if(active)return;
    $('#home').dispatchEvent(new Event('enter-atlas'));
    active=true;
    cancelAnimationFrame(hoverFrame);
    body.classList.add('flying');
    try{scene.measure();destinations()}catch{skip();return}
    started=last=performance.now();closing=0;
    raf=requestAnimationFrame(run);
  }
  function directInput(e){return e.ctrlKey||e.shiftKey||e.metaKey||e.altKey}
  addEventListener('keydown',e=>{
    if(active&&!landing&&e.key==='Tab'){
      e.preventDefault();skip();return;
    }
    if(dlg.open||directInput(e))return;
    if(active&&e.key==='Escape'){e.preventDefault();skip();return}
    if(e.code!=='Space'||(!active&&(scrollY>8||![body,document.documentElement,enter].includes(e.target))))return;
    e.preventDefault();if(!e.repeat)begin('space');
  });
  addEventListener('keyup',e=>{if(e.code==='Space')down.delete('space')});
  enter.addEventListener('click',e=>{if(!directInput(e)){e.preventDefault();if(!active)begin()}});
  for(const target of [canvas,enter]) {
    target.addEventListener('pointerdown',e=>{
      if(e.button!==0||!e.isPrimary||directInput(e))return;
      if(e.pointerType==='touch'){
        // A swipe through the artwork must always retain ordinary page scrolling.
        clearTimeout(holdTimer);holdTimer=setTimeout(()=>begin(e.pointerId),300);
      } else {
        e.preventDefault();begin(e.pointerId);
      }
    });
  }
  canvas.addEventListener('click',e=>{if(!active&&!directInput(e))begin()});
  for(const ev of ['pointerup','pointercancel'])addEventListener(ev,e=>{
    clearTimeout(holdTimer);down.delete(e.pointerId);
  });
  addEventListener('blur',()=>{clearTimeout(holdTimer);down.clear()});
  function hover(){
    hoverFrame=0;
    if(active||reduce.matches||scrollY>8)return;
    f.attract+=(near-f.attract)*.18;
    if(Math.abs(near-f.attract)<.009)f.attract=near;
    scene.paint(0);
    if(f.attract!==near)hoverFrame=requestAnimationFrame(hover);
  }
  function attract(v){
    if(v===near||active||reduce.matches)return;
    near=v;
    if(!hoverFrame)hoverFrame=requestAnimationFrame(hover);
  }
  canvas.addEventListener('pointerleave',()=>attract(0));
  addEventListener('pointermove',e=>{
    if(!active&&e.pointerType!=='touch') {
      const d=Math.hypot(e.clientX-innerWidth*.5,e.clientY-canvas.clientHeight*.54);
      attract(e.target===canvas ? .55*clamp(1-d/(innerWidth*.18)) : 0);
    } else if(active){
      point.x=clamp(e.clientX/innerWidth)*2-1;point.y=clamp(e.clientY/innerHeight)*2-1;
    }
  },{passive:true});
  for(const a of document.querySelectorAll('[data-home],[data-skip]')){
    a.addEventListener('click',e=>{
      if(directInput(e))return;
      if(active)clear();
      if(a.hasAttribute('data-home')){
        e.preventDefault();
        if(location.hash!=='#home')location.hash='home';
        scrollTo({top:0,behavior:'instant'});
        enter.focus({preventScroll:true});header();
      }
      if(a.getAttribute('href')==='#work'){e.preventDefault();navigateToWork()}
    });
  }
  addEventListener('wheel',e=>{
    if(active&&!landing&&!e.ctrlKey&&e.deltaY>0)clear();
  },{passive:true});
  addEventListener('scroll',()=>{
    if(scrollY>8){clearTimeout(holdTimer);if(active&&!landing)clear()}
  },{passive:true});
  addEventListener('resize',()=>{
    cancelAnimationFrame(resizeFrame);
    resizeFrame=requestAnimationFrame(()=>{
      scene.measure();
      if(active&&!landing)destinations();
      else if(!active)scene.paint(0);
    });
  });
  if(document.fonts)document.fonts.ready.then(()=>{if(!active)scene.paint(0);else if(!landing)destinations()});
  reduce.addEventListener('change',()=>{if(active)skip();else clear()});
  addEventListener('pagehide',clear);
})();
