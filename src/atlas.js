// The printed index and all its links work without scripting. Only fetch
// a miniature as its section enters the viewport or a visitor chooses it.
(() => {
  const sheet = document.getElementById('work');
  const home = document.getElementById('home');
  const sketches = document.querySelectorAll('.miniature');
  let artist;
  function illustrate(slot) {
    if (!slot || slot.dataset.requested) return;
    slot.dataset.requested = '1';
    const plan = slot.closest('.hill');
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData;
    const tiles = [...slot.querySelectorAll('.tile')];
    for (const tile of tiles) {
      const picture = new Image(3348, Number(tile.dataset.height));
      picture.alt = '';
      picture.decoding = 'async';
      picture.addEventListener('load', () => {
        tile.classList.add('drawn');
        if (tiles.every(t => t.classList.contains('drawn'))) slot.classList.add('printed');
      }, {once:true});
      // The overview and the detailed views use the same drawing coordinates.
      const width = tile.clientWidth * devicePixelRatio < (plan ? 980 : 595) ? 640 : 1280;
      picture.src = '/assets/art/' + tile.dataset.room + (still ? '-still-640.webp' : '-' + width + '.webp');
      tile.append(picture);
    }
    if (!artist) {
      const style = document.createElement('link');
      style.rel = 'stylesheet';
      style.href = '/assets/ink.css';
      document.head.append(style);
      artist = import('/assets/ink.js');
    }
    artist.then(module => module.mount(slot, Boolean(still)));
  }
  function showSection(target) {
    const section = target?.closest('.chapter, #work');
    if (section) illustrate(section.querySelector('.miniature'));
  }
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(changes => {
      for (const change of changes) {
        if (!change.isIntersecting) continue;
        const slot = change.target;
        illustrate(slot);
        slot.closest('.painting').classList.add('arrived');
        observer.unobserve(slot);
      }
    });
    for (const slot of sketches) observer.observe(slot);
  } else {
    sketches.forEach(illustrate);
  }
  const localTarget = hash => document.getElementById(hash.slice(1));
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (link) showSection(localTarget(link.hash));
  }, {capture:true});
  addEventListener('hashchange', () => showSection(localTarget(location.hash)));
  home.addEventListener('enter-atlas', () => showSection(sheet));

  // Fresh tabs retain the opening. A repeat visit within this tab can start
  // with the work. Never override a link, a reload or browser history.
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
    for (let i = 0; i < regions.length; i++) {
      const r = regions[i].getBoundingClientRect();
      if (r.top <= innerHeight * .35 && r.bottom >= innerHeight * .35) next = i;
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
