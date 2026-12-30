// Enhance ordinary image links. Reading, linking and downloading do not
// require JavaScript; this just lets people inspect a dense plot in place.
(() => {
  const links = document.querySelectorAll('.zoom');
  if (!links.length || typeof HTMLDialogElement === 'undefined') return;
  const viewer = document.createElement('dialog');
  viewer.className = 'viewer';
  viewer.setAttribute('aria-labelledby', 'viewer-title');
  viewer.innerHTML =
    '<div class="viewer-tools">' +
      '<strong id="viewer-title"></strong>' +
      '<div class="scale-buttons">' +
        '<button type="button" aria-label="Zoom out">−</button>' +
        '<button type="button" aria-label="Fit entire figure">Fit</button>' +
        '<button type="button" aria-label="Zoom in">+</button>' +
      '</div>' +
      '<button type="button" autofocus aria-label="Close figure">Close</button>' +
    '</div>' +
    '<div class="viewport" tabindex="0" role="region" aria-label="Figure, scroll to pan">' +
      '<img draggable="false" alt="">' +
    '</div>' +
    '<div class="viewer-bottom"><span role="status"></span><a>Original ↗</a></div>';
  const [less, fit, more, close] = viewer.querySelectorAll('button');
  const panel = viewer.querySelector('.viewport');
  const picture = viewer.querySelector('img');
  const hint = viewer.querySelector('[role=status]');
  const scales = [1, 1.5, 2, 3, 4, 6, 8];
  let step = 0, source, drag;
  function draw(next, x, y) {
    const vw = panel.clientWidth, vh = panel.clientHeight;
    if (x == null) x = (panel.scrollLeft + vw / 2) / Math.max(vw, panel.scrollWidth);
    if (y == null) y = (panel.scrollTop + vh / 2) / Math.max(vh, panel.scrollHeight);
    const width = +source.getAttribute('width'), height = +source.getAttribute('height');
    const base = Math.min(vw, vh * width / height);
    step = Math.max(0, Math.min(next, scales.length - 1));
    picture.style.width = Math.floor(base * scales[step]) + 'px';
    panel.scrollLeft = (panel.scrollWidth * x) - vw / 2;
    panel.scrollTop = (panel.scrollHeight * y) - vh / 2;
    panel.classList.toggle('pan', step > 0);
    less.disabled = step === 0;
    more.disabled = step === scales.length - 1;
    hint.textContent = step ? scales[step] + '× · Drag or scroll to pan' : 'Entire figure';
  }
  for (const link of links) {
    link.setAttribute('aria-haspopup', 'dialog');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Zoom';
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-label', 'Zoom figure ' + link.parentNode.id.split('-')[1]);
    link.parentNode.querySelector('.figure-tools').prepend(button);
    const inspect = e => {
      if (e.metaKey || e.shiftKey || e.altKey || e.ctrlKey) return;
      e.preventDefault();
      source = link.querySelector('img');
      const label = link.parentNode.querySelector('.permalink').textContent;
      viewer.querySelector('strong').textContent = label;
      viewer.querySelector('a').href = link.href;
      picture.alt = source.alt;
      picture.width = +source.getAttribute('width');
      picture.height = +source.getAttribute('height');
      picture.src = link.href;
      const box = source.getBoundingClientRect();
      if (!viewer.isConnected) document.body.append(viewer);
      viewer.showModal();
      const pointed = e.currentTarget === link && e.detail;
      const x = pointed ? (e.clientX - box.left) / box.width : .5;
      const y = pointed ? (e.clientY - box.top) / box.height : .5;
      draw(panel.clientWidth < 600 ? 2 : 0, x, y);
    };
    link.addEventListener('click', inspect);
    button.addEventListener('click', inspect);
  }
  close.addEventListener('click', () => viewer.close());
  more.addEventListener('click', () => draw(step + 1));
  less.addEventListener('click', () => draw(step - 1));
  fit.addEventListener('click', () => draw(0));
  viewer.addEventListener('click', e => {
    if (e.target !== viewer) return;
    const r = viewer.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) viewer.close();
  });
  viewer.addEventListener('keydown', e => {
    if (e.altKey || e.metaKey || e.ctrlKey) return;
    const delta = {
      ArrowLeft: [-56, 0], ArrowRight: [56, 0],
      ArrowUp: [0, -56], ArrowDown: [0, 56]
    }[e.key];
    if (delta && step > 0) {
      e.preventDefault();
      panel.scrollBy(...delta);
      return;
    }
    if (['+', '=', '-', '0'].includes(e.key)) {
      e.preventDefault();
      draw(e.key === '0' ? 0 : step + (e.key === '-' ? -1 : 1));
    }
  });
  panel.addEventListener('pointerdown', e => {
    // Touch uses native scrolling, including momentum and browser zoom.
    if (e.pointerType === 'touch' || e.button !== 0 || !step) return;
    panel.setPointerCapture(e.pointerId);
    drag = { x: e.clientX + panel.scrollLeft, y: e.clientY + panel.scrollTop };
  });
  panel.addEventListener('pointermove', e => {
    if (!drag || !panel.hasPointerCapture(e.pointerId)) return;
    panel.scrollLeft = drag.x - e.clientX;
    panel.scrollTop = drag.y - e.clientY;
  });
  panel.addEventListener('lostpointercapture', () => { drag = null; });
  addEventListener('resize', () => { if (viewer.open) draw(step); });
})();
