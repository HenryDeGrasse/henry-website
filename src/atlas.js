// The printed index and all its links work without scripting. Only fetch
// a miniature as its section enters the viewport or a visitor chooses it.
(() => {
  const sheet = document.getElementById('work');
  const home = document.getElementById('home');
  const sketches = document.querySelectorAll('.miniature');
  function illustrate(slot) {
    if (!slot || slot.firstElementChild) return;
    const picture = new Image(1536, 1024);
    picture.alt = '';
    picture.decoding = 'async';
    picture.addEventListener('load', () => slot.classList.add('printed'), {once:true});
    picture.sizes = slot.dataset.sizes;
    picture.srcset = slot.dataset.srcset;
    picture.src = slot.dataset.src;
    slot.append(picture);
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
