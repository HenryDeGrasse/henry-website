// Keep art, music, game and papers out of the first page load.
(() => {
  const sheet=document.getElementById('work');
  const home=document.getElementById('home');
  const plate=document.querySelector('.plate');
  let pending;
  function illustrate() {
    if (pending) return pending;
    const style=document.createElement('link');
    style.rel='stylesheet';style.href='/assets/ink.css';
    document.head.append(style);
    pending=import('/assets/ink.js').then(artist=>{
      window.Hill.module=artist;
      artist.mount(plate);
    }).catch(()=>{
      // Reading and direct links remain available even in an older webview.
      const still=new Image();
      still.src='/assets/art/city-still.webp';
      still.alt='Meridian Hill';
      plate.querySelector('.miniature').append(still);
    });
    return pending;
  }
  window.Hill={illustrate,module:null};
  const observer=new IntersectionObserver(entries=>{
    if (entries.some(e=>e.isIntersecting && e.intersectionRatio>0)) {
      illustrate();observer.disconnect();
    }
  },{threshold:[0,.01]});
  observer.observe(plate);
  const localTarget=hash=>document.getElementById(hash.slice(1));
  function showSection(section) {
    if (section?.closest('.walk')) illustrate();
  }
  document.addEventListener('click',e=>{
    const anchor=e.target.closest('a[href^="#"]');
    if (anchor) showSection(localTarget(anchor.hash));
  },{capture:true});
  addEventListener('hashchange',()=>showSection(localTarget(location.hash)));
  // A fresh visit is a front door. Browsing back or following a deep link
  // keeps the browser's saved reading position.
  const key = 'visited-map';
  try {
    const visit = performance.getEntriesByType('navigation')[0];
    if (!location.hash && !scrollY && visit?.type === 'navigate' && sessionStorage.getItem(key)) {
      history.replaceState(history.state, '', '#work');
      sheet.scrollIntoView();
    }
  } catch { /* Storage is optional. */ }
  showSection(localTarget(location.hash));
  const nav = [...document.querySelectorAll('.topbar nav a[href^="#"]')];
  const regions = nav.map(link => localTarget(link.hash));
  let remembered = false, current = -1, frame = 0;
  function where() {
    frame = 0;
    let next = -1;
    const horizon=Math.min(innerHeight*.79,Math.max(innerHeight*.35,parseFloat(getComputedStyle(sheet).scrollMarginTop)+66));
    for (let i = 0; i < regions.length; i++) {
      const r = regions[i].getBoundingClientRect();
      if (r.top <= horizon && r.bottom >= horizon) next = i;
    }
    if (next < 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 4) next = nav.length - 1;
    if (next >= 0 && !remembered) {
      remembered = true;
      try { sessionStorage.setItem(key, 'yes'); } catch { /* Optional. */ }
    }
    if (next === current) return;
    current = next;
    nav.forEach((link, i) => {
      if (i === next) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }
  const track = () => { if (!frame) frame = requestAnimationFrame(where); };
  addEventListener('scroll', track, {passive:true});
  addEventListener('resize', track);
  where();
})();
