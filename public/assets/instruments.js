// Audio and books load only on a real gesture. No remote player, tracking,
// microphone, inline script, network API or background audio loop.
(() => {
  'use strict';
  const supported = !!window.AudioContext;
  let pref = null;
  try { pref = localStorage.getItem('meridian-sound'); } catch {}
  let context, master, playing = false, revision = 0, music, opening = false;
  const loading = new Map(), voices = new Set();
  const alternative = document.getElementById('alternative');
  const soundButton = document.querySelector('.topbar .sound,.masthead .sound');
  const preferSound = () => supported && pref !== 'no';
  function refresh() {
    document.body.classList.toggle('muted-intro', !preferSound());
    if (alternative) {
      alternative.hidden = !supported;
      alternative.textContent = preferSound() ? 'Enter silently' : 'Enter with sound';
    }
    for (const b of document.querySelectorAll('.sound')) {
      b.hidden = !supported;
      b.setAttribute('aria-pressed', String(playing));
      b.title = playing ? 'Turn sound off' : 'Turn sound on';
    }
  }
  function prepare(bank) {
    if (!loading.has(bank)) {
      const ready = import('/assets/sound/'+bank+'.js').then(async data => {
        const raw = Uint8Array.from(atob(data.default), c=>c.charCodeAt(0));
        return {cues:data.cues, decoded:await context.decodeAudioData(raw.buffer)};
      }).catch(()=>{ loading.delete(bank); return null; });
      loading.set(bank, ready);
    }
    return loading.get(bank);
  }
  function silence() {
    clearTimeout(chime);
    place=null;
    revision++;
    music = null;
    const now = context?.currentTime || 0;
    for (const voice of voices) {
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setTargetAtTime(0, now, .018);
      voice.node.stop(now+.08);
    }
    voices.clear();
  }
  function set(on, remember = true) {
    if (on && supported) {
      try {
        if (!context) {
          context = new AudioContext();
          master = context.createGain();
          master.gain.value = .85;
          master.connect(context.destination);
        }
        context.resume().catch(()=>set(false,false));
        playing = true;
      } catch { playing = false; }
    } else {
      playing = false;
      silence();
    }
    if (remember) {
      pref = playing ? 'yes' : 'no';
      try { localStorage.setItem('meridian-sound',pref); } catch {}
    }
    refresh();
  }
  async function cue(name, volume=1, wait=0) {
    if (!playing || document.hidden) return;
    const bank = name==='lute' ? 'lute' : ['rose','library'].includes(name) ? 'rose' : 'leaves';
    const id = revision, at = context.currentTime + wait;
    // Give the short tactile cues first use of the connection. Keep the
    // musical entrance on the original audio clock whenever possible.
    if (bank==='lute') {
      await prepare('rose');
      if (!playing || id!==revision || document.hidden) return;
    }
    const batch = await prepare(bank);
    if (!batch || !playing || id!==revision || document.hidden) return;
    if (name!=='lute' && context.currentTime-at>(name==='rose'?.55:.38)) return;
    const [offset,duration] = batch.cues[name];
    const node = context.createBufferSource(), gain = context.createGain();
    const voice = {node,gain,name};
    if (name==='lute') {
      if (music) return;
      music = voice;
    }
    node.buffer = batch.decoded;
    gain.gain.value = volume;
    node.connect(gain).connect(master);
    voices.add(voice);
    node.onended = () => {
      voices.delete(voice);
      if (music===voice) music=null;
      node.disconnect();
      gain.disconnect();
    };
    node.start(Math.max(at,context.currentTime),offset,duration);
  }
  function arrival(on) {
    silence();
    set(on);
    if (!playing) return;
    cue('rose',.9,.14);
    cue('library',.055,1.12);
    cue('lute',.21,1.75);
  }
  let chime, place;
  function district(name) {
    if (place===name) return;
    place=name;
    clearTimeout(chime);
    if (!playing || !['library','observatory','garden'].includes(name)) return;
    prepare('leaves');
    chime=setTimeout(()=>{
      if (name==='library') cue('paper',.31);
      if (name==='observatory') cue('observatory',.12);
      if (name==='garden') cue('garden',.56);
    },310);
  }
  function toggle() {
    set(!playing);
    if (playing) {
      cue('rose',.66);
      cue('lute',.2,.67);
      if (document.querySelector('#codex[open]')) prepare('leaves');
    }
  }
  document.addEventListener('visibilitychange',()=>{
    if (!context) return;
    if (document.hidden) context.suspend().catch(()=>{});
    else if (playing) context.resume().catch(()=>set(false,false));
  });
  addEventListener('pagehide',()=>set(false,false));
  soundButton?.addEventListener('click',toggle);
  refresh();
  window.Meridian = {preferSound,arrival,district,cue,toggle,refresh,silence:()=>set(false,false)};

  // The library, catalogue and study share the exact same volume binding.
  // The direct PDF and plain HTML are independent of this enhancement.
  if (typeof HTMLDialogElement==='undefined' || !HTMLDialogElement.prototype.showModal) return;
  let sheet;
  function styles() {
    if (!sheet) {
      sheet = new Promise((ok,fail)=>{
        const css = document.createElement('link');
        css.rel='stylesheet';
        css.href='/assets/book.css';
        css.onload=ok;
        css.onerror=fail;
        document.head.append(css);
      });
    }
    return sheet;
  }
  window.Meridian.read = async (button, source=button, gesture=true)=>{
    if (opening || document.querySelector('dialog[open]')) return;
    opening=true;
    source.setAttribute('aria-busy','true');
    if (gesture && !playing && pref==='yes') set(true,false);
    if (playing) prepare('leaves');
    try {
      const [book] = await Promise.all([import('/assets/book.js'),styles()]);
      if (!document.querySelector('dialog[open]')) book.open(button,source);
    } catch {
      // A webview without module support can still read the PDF.
      if (gesture) location.assign(button.dataset.pdf);
    } finally {
      source.removeAttribute('aria-busy');
      opening=false;
    }
  };
  for (const button of document.querySelectorAll('button.volume')) {
    button.hidden=false;
    button.addEventListener('click',()=>window.Meridian.read(button));
  }
  const edition=document.querySelector('.study #book button.volume');
  if (edition) {
    // A direct link opens silently. With scripts off it points to the PDF link.
    const linked=()=>{
      if (location.hash==='#book') window.Meridian.read(edition,edition,false);
    };
    addEventListener('hashchange',linked);
    // Allow the browser to finish its own fragment scroll before focusing
    // a modal on a fresh page. Otherwise WebKit can focus the page below.
    if (location.hash==='#book') addEventListener('load',()=>requestAnimationFrame(linked),{once:true});
  }
})();
