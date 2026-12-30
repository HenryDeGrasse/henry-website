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

  const alternative=$('#alternative');
  let active=false,landing=false,raf=0,started=0;
  let hoverFrame=0,near=0,approach=0,holdTimer=0,clearTimer=0,resizeFrame=0;
  const duration=2860;
  function clear(){
    cancelAnimationFrame(raf);cancelAnimationFrame(hoverFrame);
    clearTimeout(holdTimer);clearTimeout(clearTimer);
    active=landing=false;near=approach=0;
    body.classList.remove('flying','landing');
    scene.measure();scene.paint();
  }
  function navigateToWork(){
    window.Hill.illustrate();
    // Fragment navigation can move focus a second time in WebKit.
    if(location.hash!=='#work')history.pushState(history.state,'','#work');
    work.scrollIntoView({block:'start',behavior:'instant'});
    title.focus({preventScroll:true});header();
  }
  function skip(){
    clear();navigateToWork();
  }
  function land(){
    landing=true;
    body.classList.add('landing');
    navigateToWork();
    clearTimer=setTimeout(clear,430);
  }
  function run(ms){
    if (!active || landing) return;
    const time=Math.max(0,ms-started);
    scene.paint(Math.min(time,duration));
    if(time>=duration){land();return}
    raf=requestAnimationFrame(run);
  }
  function begin(sound=!reduce.matches && window.Meridian.preferSound()){
    if(active||document.querySelector('dialog[open]'))return;
    if(scrollY>8){skip();return}
    if(!reduce.matches)window.Meridian.arrival(sound);
    window.Hill.illustrate();
    if(reduce.matches){skip();return}
    active=true;
    cancelAnimationFrame(hoverFrame);
    body.classList.add('flying');
    try{scene.measure();scene.aim()}catch{skip();return}
    started=performance.now();
    raf=requestAnimationFrame(run);
  }
  function modified(e){return e.ctrlKey||e.shiftKey||e.metaKey||e.altKey}
  addEventListener('keydown',e=>{
    if(document.querySelector('dialog[open]')||modified(e))return;
    if(active&&!landing&&(e.key==='Tab'||e.key==='Escape')){
      e.preventDefault();skip();return;
    }
    if(e.code!=='Space'||(!active&&(scrollY>8||![body,document.documentElement,enter].includes(e.target))))return;
    e.preventDefault();
    if(!e.repeat)begin();
  });
  enter.addEventListener('click',e=>{if(!modified(e)){e.preventDefault();begin()}});
  alternative.addEventListener('click',()=>begin(!window.Meridian.preferSound()));
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0||!e.isPrimary||modified(e)||active)return;
    if(e.pointerType==='touch'){
      // A swipe through the artwork must always retain ordinary page scrolling.
      clearTimeout(holdTimer);
      holdTimer=setTimeout(()=>{if(scrollY<8)begin()},350);
    } else {
      e.preventDefault();begin();
    }
  });
  canvas.addEventListener('click',e=>{if(!active&&!modified(e))begin()});
  for(const ev of ['pointerup','pointercancel','blur'])addEventListener(ev,()=>clearTimeout(holdTimer));
  function hover(){
    hoverFrame=0;
    if(active||reduce.matches||scrollY>8)return;
    approach+=(near-approach)*.18;
    if(Math.abs(near-approach)<.009)approach=near;
    scene.paint(0,approach);
    if(approach!==near)hoverFrame=requestAnimationFrame(hover);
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
      attract(e.target===canvas ? .51*clamp(1-d/(innerWidth*.18)) : 0);
    }
  },{passive:true});
  for(const a of document.querySelectorAll('[data-home],[data-skip]')){
    a.addEventListener('click',e=>{
      if(modified(e))return;
      if(active)clear();
      if(a.hasAttribute('data-home')){
        e.preventDefault();
        if(location.hash!=='#home')history.pushState(history.state,'','#home');
        window.Meridian.silence();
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
      if(active&&!landing)scene.aim();
      else if(!active)scene.paint();
    });
  });
  document.fonts?.ready.then(()=>{if(!active)scene.paint();else if(!landing)scene.aim()});
  reduce.addEventListener('change',()=>{if(active)skip();else clear()});
  addEventListener('pagehide',clear);
})();
