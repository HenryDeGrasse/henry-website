// Older bookmarks opened the illustrated edition at the site root.
// Only named destinations carry over. Ordinary links and scrolling stay native.
(() => {
  const printCV = document.querySelector('#print-cv');
  if (printCV) {
    printCV.hidden = false;
    printCV.addEventListener('click', () => window.print());
    return;
  }
  if (!document.querySelector('.pages.front')) return;
  const destinations = new Set(['#home','#work','#research','#engineering','#garden',
    '#about','#art-notes','#bend','#backgammon','#supportops']);
  async function bookmark() {
    const hash = location.hash;
    if (!destinations.has(hash)) return;
    // Finish the one miniature and typeface before replacing a cold bookmark.
    // A second navigation must never take the reader away from a newer choice.
    if (document.readyState !== 'complete') {
      await new Promise(resolve => addEventListener('load', resolve, {once:true}));
    }
    await document.fonts.ready;
    if (location.hash === hash) location.replace('/city/' + hash);
  }
  bookmark();
  addEventListener('hashchange', bookmark);
  function light() {
    const hour = new Date().getHours();
    document.documentElement.classList.toggle('evening', hour >= 18 || hour < 6);
  }
  light();
  addEventListener('pageshow', light);
  document.addEventListener('visibilitychange', light);
})();
