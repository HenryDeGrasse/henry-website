import {BAR, OFF, HUMAN, COMPUTER, start, pips, opening, roll, expand, turns, move, choose, result} from './rules.js';
import {display, view, drag} from './board.js';

const $ = id => document.getElementById(id);
const quiet = matchMedia('(prefers-reduced-motion:reduce)');
const phone = matchMedia('(max-width:700px), (max-height:520px) and (pointer:coarse)');
const table = $('board');
const scores = [$('human'), $('computer')];
const points = [scores[HUMAN].querySelector('.off')];
const pointName = p => p===BAR ? 'Bar' : p===OFF ? 'Off' : String(p);
const describe = ({from,to}) => pointName(from)+' → '+pointName(to);
const asHuman = ({from,to}) => describe({from:from===BAR ? BAR : BAR-from, to:to===0 ? 0 : BAR-to});
const modal = () => document.querySelector('dialog[open]');
const unique = items => [...new Set(items)];

for (let n=1; n<=24; n++) {
  const point=document.createElement('button');
  point.className='point';
  point.dataset.point=n;
  table.append(point);
  points[n]=point;
}
points[BAR]=$('bar');

const GAME_KEY='garden.backgammon.game.v1';
const VIEW_KEY='garden.backgammon.view.v1';
function read(key) {
  try { return sessionStorage.getItem(key); } catch { return null; }
}
function store(key, value) {
  try {
    if (value===null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key,value);
  } catch { /* The game also works with storage disabled. */ }
}

let saved=read(GAME_KEY), camera=read(VIEW_KEY);
let board, phase, dice, player, original, candidates, actions, picked;
let lesson, round, activeTimer, grabbed, dragEnded=false;

function save() {
  if (lesson) return;
  saved=phase==='opening' ? null : JSON.stringify({
    phase, round, player, dice, original, path:actions.map(a=>[a.from,a.die]), picked,
  });
  store(GAME_KEY,saved);
}

function validBoard(tracks) {
  return Array.isArray(tracks) && tracks.length===2 &&
    tracks.every(track=>Array.isArray(track) && track.length===26 &&
      track.every(n=>Number.isInteger(n) && n>=0 && n<=15) &&
      track.reduce((a,b)=>a+b)===15 && track[OFF]<15) &&
    tracks[0].every((n,i)=>!i || i===BAR || !n || !tracks[1][BAR-i]);
}

// A saved position contains the start of just this turn and its chosen
// steps. Rebuild all derived data and reject any step that is no longer legal.
function restore() {
  if (!saved || saved.length>1024) return false;
  let state;
  try { state=JSON.parse(saved); } catch { return false; }
  if (!state || !validBoard(state.original) || ![HUMAN,COMPUTER].includes(state.player) ||
      !['move','roll','computer','over'].includes(state.phase) ||
      !Number.isSafeInteger(state.round) || state.round<1 ||
      !Array.isArray(state.dice) || state.dice.length!==2 ||
      !state.dice.every(n=>Number.isInteger(n) && n>0 && n<7) ||
      !Array.isArray(state.path) || state.path.length>4) return false;
  if ((state.phase==='move' && state.player!==HUMAN) ||
      (['computer','roll'].includes(state.phase) && state.player!==COMPUTER)) return false;
  const lines=turns(state.original,state.player,state.dice);
  const line=state.player===COMPUTER ? choose(state.original,COMPUTER,lines)||[] :
    lines.find(line=>state.path.every((p,i)=>p?.[0]===line[i]?.from && p?.[1]===line[i]?.die))||[];
  if (state.path.length>line.length || state.path.some((p,i)=>!Array.isArray(p) ||
      p[0]!==line[i].from || p[1]!==line[i].die)) return false;
  if (['roll','over'].includes(state.phase) && state.path.length!==line.length) return false;
  const moves=line.slice(0,state.path.length);
  const at=moves.reduce((pos,step)=>move(pos,state.player,step),state.original);
  if ((state.phase==='over' && !result(at,state.player)) ||
      (state.phase==='roll' && result(at,state.player))) return false;
  ({phase, round, player, dice, original}=state);
  board=at;
  candidates=lines;
  actions=moves;
  picked=nextSteps().some(a=>a.from===state.picked) ? state.picked : null;
  render();
  if (phase==='computer') later(()=>runBot(line),360);
  return true;
}

function begin() {
  clearTimeout(activeTimer);
  board=original=start();
  dice=[];
  phase='opening';
  round=0;
  player=HUMAN;
  candidates=[];
  actions=[];
  picked=null;
  if (lesson) startTurn(HUMAN,[3,1]);
  else render();
}

function later(task,ms) {
  clearTimeout(activeTimer);
  activeTimer=setTimeout(function run() {
    if (modal()) activeTimer=setTimeout(run,150);
    else task();
  },quiet.matches ? 90 : ms);
}

function startTurn(side,pair) {
  player=side;
  dice=pair;
  original=board;
  actions=[];
  picked=null;
  round++;
  candidates=turns(board,player,dice);
  phase=player===HUMAN ? 'move' : 'computer';
  render();
  if (player===COMPUTER) {
    const line=choose(board,player,candidates)||[];
    later(()=>runBot(line),line.length?640:1050);
  }
}

function runBot(line) {
  if (actions.length<line.length) {
    play(line[actions.length]);
    later(()=>runBot(line),550);
  } else {
    phase=result(board,COMPUTER) ? 'over' : 'roll';
    render();
  }
}

function confirm() {
  if (lesson) {
    if (board[HUMAN][5]===2) changeMode(false);
    else begin();
  } else if (phase==='opening') {
    const first=opening();
    startTurn(first.player,first.dice);
  } else if (phase==='roll') {
    startTurn(HUMAN,roll());
  } else if (phase==='move' && !nextSteps().length) {
    if (result(board,HUMAN)) {
      phase='over';
      render();
    } else startTurn(COMPUTER,roll());
  } else if (phase==='over') begin();
}

// A choice is available only if the actions already played are a prefix of
// a legal full turn. With two bear-off dice leading to the same destination,
// the board plays the smaller number first. The move list offers both.
function nextSteps() {
  if (phase!=='move') return [];
  const available=new Map();
  for (const line of candidates) {
    if (!actions.every((a,i)=>line[i].from===a.from && line[i].die===a.die)) continue;
    const step=line[actions.length];
    if (step) available.set(step.from*10+step.die,step);
  }
  return [...available.values()].sort((a,b)=>b.from-a.from || a.die-b.die);
}

function play(step, dragged=false) {
  const before=board;
  actions.push(step);
  board=move(board,player,step);
  picked=null;
  render(dragged ? null : {side:player,step,before});
}

function undo() {
  if (phase!=='move' || !actions.length) return;
  actions.pop();
  picked=null;
  board=actions.reduce((b,step)=>move(b,HUMAN,step),original);
  render();
}

function select(n, keyboard=false, fromButton=false, dragged=false) {
  const steps=nextSteps();
  if (!steps.length) return;
  const target=steps.find(step=>step.from===picked && step.to===n);
  if (target) play(target,dragged);
  else {
    picked=picked!==n && steps.some(step=>step.from===n) ? n : null;
    render();
  }
  if (keyboard) {
    const next=fromButton ? $('steps').firstElementChild :
      table.querySelector('.target') || document.querySelector('.off.target') || table.querySelector('.source');
    (next||$('primary')).focus({preventScroll:true});
  }
}

function showMoves() {
  const steps=nextSteps();
  if (!steps.length || modal()) return;
  const choices=$('choices');
  choices.replaceChildren();
  for (const step of steps) {
    const button=document.createElement('button');
    const die=document.createElement('span');
    die.className='choices-label';
    die.textContent='Die '+step.die;
    button.className='outline';
    button.append(describe(step),die);
    button.onclick=()=>{
      $('options').close();
      play(step);
      (!nextSteps().length ? $('primary') : $('moves')).focus({preventScroll:true});
    };
    choices.append(button);
  }
  $('options').showModal();
}

function quickButtons(sources,targets) {
  const row=$('steps');
  row.replaceChildren();
  const options=picked===null ? sources.slice(0,sources.length>4 ? 3 : 4) : [...targets,picked];
  for (const n of options) {
    const button=document.createElement('button');
    button.value=n;
    if (picked===n) {
      button.textContent='Cancel';
      button.className='cancel';
    } else if (picked!==null) {
      button.textContent=describe({from:picked,to:n});
      button.setAttribute('aria-label','Move from '+pointName(picked)+' to '+pointName(n));
    } else {
      button.textContent=n===BAR ? 'Enter from bar' : 'Pt. '+n;
      button.setAttribute('aria-label',n===BAR ? 'Enter from bar' : 'Choose point '+n);
    }
    button.onclick=e=>select(n,e.detail===0,true);
    row.append(button);
  }
  if (picked===null && sources.length>4) {
    const more=document.createElement('button');
    more.textContent='+'+(sources.length-3)+' more';
    more.onclick=showMoves;
    row.append(more);
  }
}

function drawBoard(steps,animation) {
  const sources=unique(steps.map(a=>a.from));
  const targets=unique(steps.filter(a=>a.from===picked).map(a=>a.to));
  for (let n=0; n<=BAR; n++) {
    const point=points[n];
    const own=board[HUMAN][n], other=n && n<BAR ? board[COMPUTER][BAR-n] : 0;
    const source=sources.includes(n);
    const target=targets.includes(n);
    const selected=n===picked;
    point.classList.toggle('picked',selected);
    point.classList.toggle('source',source && picked===null);
    point.classList.toggle('target',target);
    point.tabIndex=(source && picked===null) || selected || target ? 0 : -1;
    point.setAttribute('aria-disabled',String(!source && !target));
    const label=n===OFF ? 'Bear off' : n===BAR ? 'Your bar' : 'Point '+n;
    const contents=own ? own+' ivory' : other ? other+' blue' : 'empty';
    const hint=target ? ', destination' : selected ? ', selected' : source ? ', can move' : '';
    point.setAttribute('aria-label',label+', '+contents+hint);
    point.title=label+' · '+contents;
  }
  $('their-bar').setAttribute('aria-label','Traveler bar, '+board[COMPUTER][BAR]+' blue');
  for (const [side,row] of scores.entries()) {
    const distance=pips(board[side]);
    row.querySelector('.pips').textContent=distance+(distance===1?' pip':' pips');
    const off=row.querySelector('.off');
    off.textContent=off.classList.contains('target') ? 'Off →' : board[side][OFF]+'/15 off';
  }
  display({board,sources,targets,selected:picked,dice:expandSafe(),actions},animation);
  quickButtons(sources,targets);
}

function expandSafe() {
  return dice.length ? expand(dice) : [];
}

function instructions(choosing) {
  const firstMove=round===1 && !actions.length;
  const count=expandSafe().length-actions.length;
  const legal=(candidates[0]?.length||0)-actions.length;
  const note=actions.map(player===HUMAN ? describe : asHuman).join(' · ');
  const rollText=dice.length ? dice.join('–') : '';
  let history=rollText+' · '+(note||legal+' '+(legal===1 ? 'move' : 'moves'));
  if (choosing && actions.length) {
    const left=unique(nextSteps().map(step=>step.die));
    const last=describe(actions.at(-1));
    history=last+' · '+(legal===1 ? 'Play '+left.join(' or ') : legal+' more with '+left[0]);
  }
  let title, message, button;
  if (phase==='opening') {
    title='Opening roll';
    history='You play ivory. The Traveler plays blue.';
    message='Roll one die each. The higher roll goes first and plays both numbers.';
    button='Roll dice';
  } else if (phase==='computer') {
    title=candidates.length ? 'Traveler’s turn' : 'Traveler passes';
    message=!candidates.length ? 'Blue has no legal moves.' :
      firstMove ? 'The Traveler won the opening roll.' : 'The blue checkers move toward point 24.';
    button='Playing…';
  } else if (phase==='roll') {
    title='Your roll';
    history='Blue · '+(note||'No legal move');
    message=board[HUMAN][BAR] ? 'You were hit. Roll to bring your checkers back from the center bar.' :
      'Roll both dice to begin your next turn.';
    button='Roll dice';
  } else if (phase==='over') {
    title=player===HUMAN ? 'You win!' : 'Computer wins';
    history='Game over in '+round+' turns';
    message=result(board,player)+'. '+(player===HUMAN?'You moved':'The Traveler moved')+' all 15 checkers off the board.';
    button='Play again';
  } else if (!choosing && lesson) {
    if (board[HUMAN][5]===2) {
      title='You made point 5!';
      message='Two checkers hold the point. Blue can’t land here or hit either one.';
      button=saved ? 'Resume your game' : 'Play a full game';
    } else {
      title='A different line';
      message='Try 8 → 5 and 6 → 5 in either order. A pair keeps blue off point 5.';
      button='Try again';
    }
  } else if (!choosing) {
    const won=Boolean(result(board,HUMAN));
    title=!actions.length ? 'No legal moves' : won ? 'Last checker off' : 'Ready to finish?';
    if (!actions.length) history=rollText+' · Blocked';
    message=!actions.length ? 'Your roll is blocked. Pass the dice to the Traveler.' :
      won ? 'Confirm your last move to finish the game.' :
      count>0 ? 'No more legal moves. End your turn or undo a step.' :
      'All dice played. End your turn or undo a step.';
    button=!actions.length ? 'Pass turn' : won ? 'Finish game' : 'End turn';
  } else {
    title=picked===BAR ? 'Re-enter' : picked!==null ? 'From point '+picked :
      lesson ? 'Ivory to move' : firstMove ? 'You go first' : 'Your move';
    if (picked!==null) {
      const targets=unique(nextSteps().filter(step=>step.from===picked).map(step=>pointName(step.to)));
      message='Choose '+targets.join(' or ')+'. Select the same checker to cancel.';
    } else if (lesson) {
      message=firstMove ? 'Use 3 and 1 to put a pair on point 5. Choose a green star or a button.' :
        board[HUMAN][5]===1 ? 'One checker on point 5. Which checker can join it?' :
        'Try your second move, or use Undo to aim both checkers at point 5.';
    } else if (board[HUMAN][BAR]) {
      message='Select the ivory checker on the center bar to re-enter.';
    } else if (nextSteps().some(step=>step.to===OFF)) {
      message='Choose an ivory checker, then Off or a highlighted point.';
    } else {
      message='Choose a green star, then a destination. Ivory moves from 24 to 1.';
    }
  }
  return {title,history,message,button};
}

function render(animation=null) {
  const steps=nextSteps();
  const choosing=steps.length>0;
  drawBoard(steps,animation);
  const {title,history,message,button}=instructions(choosing);
  $('status').textContent=title;
  $('message').textContent=message;
  $('dice').textContent=history;
  $('dice').classList.toggle('four',dice.length===2 && dice[0]===dice[1]);
  $('tag').textContent=lesson ? 'Opening challenge' : 'Browser opponent';
  $('primary').hidden=choosing;
  $('primary').disabled=phase==='computer';
  $('primary').querySelector('span').textContent=button||'';
  $('primary').querySelector('kbd').hidden=phase==='computer';
  $('steps').hidden=!choosing;
  $('moves').hidden=!choosing;
  $('undo').disabled=phase!=='move' || !actions.length;
  $('reset').textContent=lesson ? 'Reset turn' : 'New game';
  $('reset').disabled=lesson ? !actions.length && picked===null : phase==='opening';
  $('panel').classList.toggle('thinking',phase==='computer');
  save();
}

for (const [n,button] of points.entries()) {
  button.onclick=e=>{
    if (e.detail && dragEnded) return;
    select(n,e.detail===0);
  };
}

function clearDrag() {
  if (!grabbed) return;
  if (grabbed.moving) drag(null);
  document.querySelector('.over')?.classList.remove('over');
  grabbed=null;
}
function underPointer(e) {
  return document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-point]');
}
document.addEventListener('pointerdown', e=>{
  dragEnded=false;
  if (!e.isPrimary || e.button!==0 || modal()) return;
  const point=e.target.closest('.source, .picked');
  if (!point) return;
  grabbed={point,x:e.clientX,y:e.clientY,id:e.pointerId};
  point.setPointerCapture(e.pointerId);
});
document.addEventListener('pointermove',e=>{
  if (!grabbed || grabbed.id!==e.pointerId) return;
  if (!grabbed.moving) {
    if (Math.hypot(grabbed.x-e.clientX,grabbed.y-e.clientY)<7) return;
    picked=Number(grabbed.point.dataset.point);
    grabbed.moving=true;
    render();
  }
  drag({x:e.clientX,y:e.clientY,source:picked});
  const target=underPointer(e);
  document.querySelector('.over')?.classList.remove('over');
  if (target?.classList.contains('target')) target.classList.add('over');
});
document.addEventListener('pointerup',e=>{
  if (!grabbed || grabbed.id!==e.pointerId) return;
  dragEnded=Boolean(grabbed.moving);
  const target=underPointer(e);
  clearDrag();
  if (dragEnded && target?.classList.contains('target')) select(Number(target.dataset.point),false,false,true);
});
document.addEventListener('pointercancel',clearDrag);
window.addEventListener('blur',clearDrag);

function setView(preference,immediate=false) {
  const angled=preference ? preference==='angle' : !phone.matches;
  $('angle').setAttribute('aria-pressed',String(angled));
  $('flat').setAttribute('aria-pressed',String(!angled));
  view(angled,immediate);
}
for (const key of ['angle','flat']) {
  $(key).onclick=()=>{
    camera=key;
    store(VIEW_KEY,key);
    setView(key);
  };
}
phone.addEventListener('change',()=>{ if (!camera) setView(null,true); });

function activate() {
  const study=location.hash==='#opening';
  if (study===lesson) return;
  clearTimeout(activeTimer);
  clearDrag();
  modal()?.close();
  lesson=study;
  document.title=(lesson ? 'The 3–1 opening' : 'Backgammon')+' · Henry deGrasse';
  $('table').hidden=$('help').hidden=false;
  $('lead').textContent=lesson ? 'Your opening roll is 3–1. Can you make point 5?' :
    'Play a single game against the Traveler, a rule-based opponent in your browser.';
  $('switch').href=lesson ? './' : './#opening';
  $('switch').querySelector('span').textContent=lesson ? (saved ? 'Resume game' : 'Full game') : '3–1 challenge';
  $('lesson-help').hidden=!lesson;
  setView(camera,true);
  if (lesson || !restore()) begin();
}

function changeMode(study) {
  history.pushState(null,'',study?'./#opening':'./');
  activate();
}
$('switch').onclick=e=>{
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  changeMode(!lesson);
};
window.addEventListener('hashchange',activate);
window.addEventListener('popstate',activate);
$('primary').onclick=confirm;
$('moves').onclick=showMoves;
$('undo').onclick=undo;
$('help').onclick=()=>$('guide').showModal();
$('reset').onclick=()=>{
  if (lesson || phase==='over') return begin();
  $('restart').showModal();
};
$('restart').addEventListener('submit',event=>{
  if (event.submitter?.value==='reset') begin();
});

document.addEventListener('keydown',e=>{
  if (modal() || e.metaKey || e.ctrlKey || e.altKey || grabbed || e.repeat) return;
  if (e.key==='Escape') { picked=null; render(); }
  else if (e.key.toLowerCase()==='u') undo();
  else if (e.key.toLowerCase()==='m') showMoves();
  else if (e.key==='?') $('guide').showModal();
  else if (e.code==='Space' && !e.target.closest('button:not([aria-disabled=true]),a') && !$('primary').hidden) {
    e.preventDefault();
    confirm();
  } else if (e.key.startsWith('Arrow') && e.target.dataset.point) {
    e.preventDefault();
    const n=Number(e.target.dataset.point);
    let next=n;
    if (e.key==='ArrowUp' || e.key==='ArrowDown') next=BAR-n;
    else next+=(n<=12?-1:1)*(e.key==='ArrowRight'?1:-1);
    points[next]?.focus({preventScroll:true});
  }
});
activate();
