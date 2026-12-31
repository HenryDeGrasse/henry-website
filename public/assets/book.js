// The binding is decoration. Every numbered sheet is rendered directly from
// the released PDF, including figures, footnotes and original typography.
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const glyph='<svg viewBox="0 0 48 48" aria-hidden="true"><use href="#star"/></svg>';
const ornament='<span class="ornament" aria-hidden="true">✧</span>';
const arrow='<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#arrow"/></svg>';
const label=(node, text)=>{node.setAttribute('aria-label',text);node.title=text};
const filigree='<svg class="filigree" viewBox="0 0 100 100" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.15">'+
  '<path d="M9 91V57C9 27 27 9 57 9h34M16 63C16 28 27 16 63 16M8 8l8 8m-6 32C21 19 49 24 38 34c-9 5-8-10 10-24M11 72q18-36 6-37M72 11q-36 18-37 6"/>'+
  '<path d="M24 24Q6 26 10 9Q26 6 24 24M58 9l6-3 6 3-6 3zm-49 49 3 6-3 6-3-6z" fill="currentColor"/></svg>';

function binding(data) {
  const dlg=document.createElement('dialog');
  dlg.id='codex';
  dlg.setAttribute('aria-label','Book · '+data.label);
  dlg.innerHTML='<header class="binding-head"><div class="book-id">'+glyph+'<span></span></div>'+
    '<nav aria-label="Reading options"><a class="plain">Study</a><a class="original">PDF ↗</a>'+
    '<button type="button" class="shut" aria-label="Close book" autofocus><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5 19 19 M19 5 5 19" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></button></nav></header>'+
    '<div class="reading-desk"><div class="binding" aria-busy="true">'+
    '<div class="gathering"></div>'+
    '<div class="front-board" aria-hidden="true"><div class="tooling"><span>Meridian Hill</span>'+glyph+'<strong></strong>'+ornament+
    '<small>Henry deGrasse</small>'+filigree.repeat(4)+'</div></div></div>'+
    '<div class="book-message" role="status">Opening the book…</div></div>'+
    '<footer class="binding-tools"><div class="book-left"><button class="restart">Cover</button></div>'+
    '<div class="leaf-buttons"><button class="prev" aria-label="Previous page">'+arrow+'</button>'+
    '<form method="dialog"><label>Page <input type="number" inputmode="numeric" min="1" value="1" aria-label="Page number"></label>'+
    '<span class="of" aria-live="polite"></span></form><button class="next" aria-label="Next page">'+arrow+'</button></div>'+
    '<div class="magnifier"><button class="shrink" aria-label="Zoom out">−</button><button class="scale">Fit</button>'+
    '<button class="grow" aria-label="Zoom in">+</button></div></footer>';
  dlg.querySelector('.book-id span').textContent=data.label;
  dlg.querySelector('.tooling strong').textContent=data.label;
  dlg.querySelector('.plain').href=data.study;
  dlg.querySelector('.original').href=data.pdf;
  const sound=document.querySelector('.topbar .sound,.masthead .sound')?.cloneNode(true);
  if (sound) {
    dlg.querySelector('.book-left').prepend(sound);
    sound.addEventListener('click',()=>window.Meridian?.toggle());
  }
  return dlg;
}
// Keep one decoded print for the title page, inside cover and later turns.
// Removing a temporary turning leaf must never cancel an in-flight image.
let cityPrint;
function illustrate(canvas) {
  if(!cityPrint) {
    const image=new Image();
    image.src='/assets/art/city-still.webp';
    cityPrint=image.decode().then(()=>image).catch(()=>null);
  }
  cityPrint.then(image=>{
    if(image)canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
  });
}
function endpaper(data,last) {
  const paper=document.createElement('div');
  paper.className='leaf endpaper';
  paper.innerHTML='<div class="frontispiece"><div class="inscription">Meridian Hill <i>✦</i> Library</div>'+
    '<canvas aria-hidden="true" width="1080" height="702"></canvas>'+
    '<h2></h2>'+ornament+'<p>Henry deGrasse</p></div>';
  paper.querySelector('h2').textContent=last?'End of the paper':data.title;
  illustrate(paper.querySelector('canvas'));
  return paper;
}
export function open(button,source=button) {
  if (document.querySelector('dialog[open]')) return;
  const data=button.dataset;
  const dlg=binding(data);
  document.body.append(dlg);
  const $=q=>dlg.querySelector(q);
  const desk=$('.reading-desk'),book=$('.binding'),stack=$('.gathering');
  const input=$('input'),status=$('.book-message');
  let task,doc,closed=false,studyRequested=false,epoch=0,page=1,selected=1,zoom=0,double=false,ratio=.77;
  let shown=0,folding,opening,swipe,timer,viewport;
  const scales=[1,1.46,2.13,3];
  const listener=new AbortController();
  const listen=(el,type,fn,opts={})=>el.addEventListener(type,fn,{...opts,signal:listener.signal});
  const jobs=new Set();
  const hideIntro=()=>{
    book.classList.remove('opening');
    $('.front-board').hidden=true;
    $('.front-board .endpaper')?.remove();
  };
  function message(text) {
    status.textContent=text;
    status.hidden=!text;
  }
  function problem() {
    if (closed) return;
    book.setAttribute('aria-busy','false');
    message('This browser couldn’t draw the page. Open the PDF or read the study above.');
    dlg.classList.add('book-error');
  }
  function clearTurn() {
    clearTimeout(opening);
    folding?.cancel();
    folding=null;
    book.querySelector('.turning')?.remove();
    book.querySelector('.underleaf')?.remove();
    book.classList.remove('turning-right','turning-left');
  }
  function appear() {
    if(reduce.matches) {hideIntro();return}
    hideIntro();
    $('.front-board').hidden=false;
    if (double) $('.front-board').append(endpaper(data,false));
    void book.offsetWidth;
    book.classList.add('opening');
    window.Meridian?.cue('paper',.57,.32);
    opening=setTimeout(hideIntro,1380);
  }
  function turn(outgoing,direction) {
    hideIntro();
    if (!outgoing || reduce.matches) return;
    // Keep the real outgoing canvas. Its reverse is the corresponding
    // incoming sheet, and the centre seam is the hinge of the spread.
    const forward=direction>0;
    const leaf=document.createElement('div');
    leaf.className='turning';
    leaf.setAttribute('aria-hidden','true');
    const face=forward?outgoing.lastElementChild:outgoing.firstElementChild;
    leaf.append(face);
    if(double) {
      const resting=outgoing.firstElementChild;
      resting.classList.add('underleaf');
      resting.setAttribute('aria-hidden','true');
      resting.inert=true;
      book.append(resting);
      const incoming=forward?stack.firstElementChild:stack.lastElementChild;
      const back=incoming.cloneNode(true);
      const orig=incoming.querySelector('canvas');
      if(orig) back.querySelector('canvas').getContext('2d').drawImage(orig,0,0);
      back.inert=true;
      leaf.append(back);
    }
    leaf.inert=true;
    book.classList.add(forward?'turning-left':'turning-right');
    book.append(leaf);
    const sign=forward?-1:1;
    const path=double ? [0,37,93,150,180] : [0,23,47,75,99];
    folding=leaf.animate(path.map((angle,i)=>({
      transform:'perspective(2600px) rotateY('+sign*angle+'deg) skewY('+(sign*[0,1,2.1,1,0][i])+'deg)'
    })),{duration:570,easing:'cubic-bezier(.36,.06,.3,1)'});
    folding.onfinish=()=>{ leaf.remove();book.querySelector('.underleaf')?.remove();folding=null };
    window.Meridian?.cue('paper',.45);
  }
  async function sheet(n,w,epochAtStart) {
    if (n<1 || n>doc.numPages) return endpaper(data,n>1);
    const pdfpage=await doc.getPage(n);
    if (closed||epochAtStart!==epoch) return;
    const paper=document.createElement('button');
    paper.type='button';
    paper.className='leaf page';
    paper.dataset.page=n;
    label(paper, (zoom?'Fit':'Enlarge')+' page '+n);
    const canvas=document.createElement('canvas');
    canvas.setAttribute('aria-hidden','true');
    paper.append(canvas);
    const natural=pdfpage.getViewport({scale:1});
    const pixels=Math.min(Math.max(1040,w*Math.max(devicePixelRatio,1.68)),2700,
        Math.sqrt(9500000*natural.width/natural.height));
    const view=pdfpage.getViewport({scale:pixels/natural.width});
    canvas.width=Math.ceil(view.width);
    canvas.height=Math.ceil(view.height);
    const job=pdfpage.render({canvasContext:canvas.getContext('2d'),viewport:view,
      background:'rgb(255,255,255)'});
    jobs.add(job);
    try {await job.promise} finally {jobs.delete(job)}
    return paper;
  }
  function arrows() {
    const atEnd=!doc || page>=doc.numPages || (double && page>1 && page+1>=doc.numPages);
    $('.prev').disabled=!doc || page===1;
    $('.next').disabled=atEnd;
    $('.grow').disabled=!doc || zoom===scales.length-1;
    $('.shrink').disabled=$('.scale').disabled=!zoom;
    $('.scale').textContent=zoom?Math.round(100*scales[zoom])+'%':'Fit';
    label($('.scale'),'Fit book');
    input.disabled=!doc;
    $('.restart').disabled=!doc;
    $('.leaf-buttons').classList.toggle('single',doc?.numPages===1);
    input.readOnly=doc?.numPages===1;
    input.value=page;
    input.max=doc?.numPages||1;
    $('.of').textContent=doc?(double&&page>1&&page<doc.numPages?'–'+(page+1):'')+' of '+doc.numPages:'';
  }
  function measure() {
    const width=desk.clientWidth,height=desk.clientHeight;
    double=zoom===0 && width>=765 && width/height>=1.18;
    const margin=width<600 ? 27 : 55;
    const available=Math.min((width-margin)/(double?2:1),(height-margin)*ratio);
    const w=zoom ? Math.max(available*scales[zoom],Math.min(width-18,700)*scales[zoom]*.86) : available;
    return {w,h:w/ratio};
  }
  function resize({w,h}) {
    book.style.setProperty('--leaf',w+'px');
    book.style.setProperty('--height',h+'px');
  }
  async function render(n,{reopen=false,flip=false,center=null}={}) {
    if (closed || !doc) return;
    const ticket=++epoch;
    clearTurn();
    for (const job of jobs) job.cancel();
    const {w,h}=measure();
    page=selected=clamp(Math.round(n)||1,1,doc.numPages);
    if(double && page>1) page-=page%2;
    arrows();
    const leafNos=double ? page===1?[0,1]:[page,page+1] : [page];
    const was=shown;
    book.setAttribute('aria-busy','true');
    try {
      const leaves=await Promise.all(leafNos.map(i=>sheet(i,w,ticket)));
      if (closed||ticket!==epoch)return;
      const outgoing=document.createElement('div');
      if (flip && page!==was) outgoing.append(...stack.children);
      stack.replaceChildren(...leaves);
      shown=page;
      resize({w,h});
      book.classList.toggle('spread-open',double);
      desk.classList.toggle('enlarged',!!zoom);
      book.classList.add('bound');
      message('');
      book.setAttribute('aria-busy','false');
      if (reopen) appear();
      else if (flip && page!==was) turn(outgoing,page-was);
      else hideIntro();
      desk.scrollTop=center?Math.max(0,center[1]*h-desk.clientHeight/2):0;
      desk.scrollLeft=center?Math.max(0,center[0]*w-desk.clientWidth/2):(desk.scrollWidth-desk.clientWidth)/2;
    } catch {if(ticket===epoch)problem()}
  }
  function change(by) {
    if (!doc || (by>0?$('.next'):$('.prev')).disabled)return;
    render(page+(double?(page===1||page===2&&by<0?by:by*2):by),{flip:zoom===0});
  }
  function magnify(value,which=selected,center=null) {
    if (zoom===value || !doc) return;
    zoom=clamp(value,0,scales.length-1);
    render(which,{center});
  }
  function close() {
    if(closed)return;
    closed=true;
    epoch++;
    listener.abort();
    clearTurn();
    clearTimeout(timer);
    viewport?.disconnect();
    for (const job of jobs) job.cancel();
    task?.destroy().catch(()=>{});
    dlg.remove();
    if(location.hash==='#book') history.replaceState(history.state,'',location.pathname+location.search);
    document.dispatchEvent(new CustomEvent('meridian-reading',{detail:false}));
    if (studyRequested) {
      document.getElementById('study')?.focus({preventScroll:true});
      // iOS restores its pre-dialog offset after the close event is sent.
      requestAnimationFrame(()=>requestAnimationFrame(()=>scrollTo(0,0)));
    } else if (source.isConnected && source.getBoundingClientRect().height) source.focus({preventScroll:true});
  }
  listen(dlg,'close',close);
  if (location.pathname===data.study) listen($('.plain'),'click',e=>{
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    studyRequested=true;
    dlg.close();
  });
  listen($('.shut'),'click',()=>dlg.close());
  listen($('.restart'),'click',()=>{zoom=0;render(1,{reopen:true})});
  listen($('.prev'),'click',()=>change(-1));
  listen($('.next'),'click',()=>change(1));
  listen($('.grow'),'click',()=>magnify(zoom+1));
  listen($('.shrink'),'click',()=>magnify(zoom-1));
  listen($('.scale'),'click',()=>magnify(0));
  function goToInput() {
    if (!doc || !input.validity.valid) return;
    const n=Number(input.value)||1;
    if (n!==page) render(n,{flip:!zoom});
  }
  listen($('form'),'submit',e=>{
    e.preventDefault();
    goToInput();
    $('.shut').focus({preventScroll:true});
  });
  listen(input,'focus',()=>input.select());
  listen(input,'change',goToInput);
  listen(window,'keydown',e=>{
    // Safari may leave focus on the document after an input or disabled
    // button is replaced. Handle the keys while this dialog is modal.
    if (!dlg.open || e.altKey || e.metaKey || e.ctrlKey || e.target===input) return;
    switch(e.key){
      case 'ArrowLeft':case 'PageUp':change(-1);break;
      case 'ArrowRight':case 'PageDown':change(1);break;
      case '+':case '=':magnify(zoom+1);break;
      case '-':magnify(zoom-1);break;
      case '0':magnify(0);break;
      case 'Home':render(1,{flip:true});break;
      case 'End':render(doc?.numPages,{flip:true});break;
      default:return;
    }
    e.preventDefault();
  });
  let lastSwipe=-Infinity;
  listen(desk,'pointerdown',e=>{
    swipe=!zoom&&e.isPrimary?[e.clientX,e.clientY]:null;
  });
  listen(desk,'pointercancel',()=>{swipe=null});
  listen(desk,'pointerup',e=>{
    if(!swipe)return;
    const dx=e.clientX-swipe[0],dy=e.clientY-swipe[1];swipe=null;
    if (Math.abs(dx)>47 && Math.abs(dx)>Math.abs(dy)*1.4) {
      lastSwipe=performance.now();
      change(dx<0?1:-1);
    }
  });
  listen(stack,'click',e=>{
    const leaf=e.target.closest('.page');
    if (!leaf || performance.now()-lastSwipe<440) return;
    const b=leaf.getBoundingClientRect();
    const center=e.detail?[(e.clientX-b.x)/b.width,(e.clientY-b.y)/b.height]:[.5,.5];
    magnify(zoom?0:1,Number(leaf.dataset.page),center);
  });
  document.dispatchEvent(new CustomEvent('meridian-reading',{detail:true}));
  dlg.showModal();
  $('.shut').focus({preventScroll:true});
  // Present the closed volume straight away, even on a slow connection.
  resize(measure());
  arrows();
  viewport=new ResizeObserver(()=>{
    if(!shown){resize(measure());return}
    clearTimeout(timer);
    timer=setTimeout(()=>render(selected),90);
  });
  viewport.observe(desk);
  (async()=>{
    const [{getDocument,GlobalWorkerOptions},source]=await Promise.all([
      import('./pdf/core.js'),import(data.study+'pages.js')
    ]);
    if(closed)return;
    GlobalWorkerOptions.workerSrc='/assets/pdf/worker.js';
    const bytes=Uint8Array.from(atob(source.default),c=>c.charCodeAt(0));
    task=getDocument({data:bytes,useWorkerFetch:false,useWasm:false,isEvalSupported:false,
      isOffscreenCanvasSupported:false,enableXfa:false});
    doc=await task.promise;
    if (closed)return;
    const first=await doc.getPage(1);
    const size=first.getViewport({scale:1});
    ratio=clamp(size.width/size.height,.45,1.45);
    await render(1,{reopen:true});
  })().catch(problem);
}
