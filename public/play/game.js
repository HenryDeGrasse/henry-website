import {BAR, OFF, HUMAN, COMPUTER, start, pips, opening, roll, expand, turns, move, choose, result} from './rules.js';

const $ = id => document.getElementById(id);
const prefersQuiet = matchMedia('(prefers-reduced-motion: reduce)');
const table = $('board');
const points = [$('human').querySelector('.off')];
const scores = [$('human'), $('computer')];
const colors = ['ivory', 'red'];
const pointName = n => n === BAR ? 'Bar' : n === OFF ? 'Off' : String(n);
const showStep = (a, b) => pointName(a) + ' → ' + pointName(b);
const describe = ({from, to}) => showStep(from, to);
const asHuman = ({from, to}) => showStep(from === BAR ? BAR : BAR - from, to === OFF ? OFF : BAR - to);
const modal = () => document.querySelector('dialog[open]');

for (let n = 1; n <= 24; n++) {
  const point = document.createElement('button');
  point.className = 'point ' + (n < 13 ? 'bottom' : 'top') + (n % 2 === 0 ? ' pale' : '');
  point.dataset.point = n;
  point.style.gridRow = n < 13 ? 2 : 1;
  const column = n < 13 ? 13 - n : n - 12;
  point.style.gridColumn = column > 6 ? column + 1 : column;
  const label = document.createElement('span');
  label.className = 'number';
  label.textContent = n;
  point.append(label);
  table.append(point);
  points[n] = point;
}
points[BAR] = $('bar');
const remoteBar = $('their-bar');

let board, phase, dice, player, original, candidates, actions, picked;
let round, lastTurn, openingTurn, activeTimer, lastStep, grabbed;
let winner = null;

function begin() {
  clearTimeout(activeTimer);
  board = start();
  dice = [];
  phase = 'opening';
  round = 0;
  player = HUMAN;
  winner = null;
  lastTurn = '';
  lastStep = null;
  original = board;
  openingTurn = false;
  candidates = [];
  actions = [];
  picked = null;
  $('arena').hidden = $('panel').hidden = $('help').hidden = false;
  render();
}

function later(task, ms) {
  clearTimeout(activeTimer);
  activeTimer = setTimeout(function run() {
    if (modal()) activeTimer = setTimeout(run, 160);
    else task();
  }, prefersQuiet.matches ? 90 : ms);
}

function startTurn(side, pair, first = false) {
  player = side;
  dice = pair;
  openingTurn = first;
  original = board;
  actions = [];
  picked = null;
  lastStep = null;
  round++;
  candidates = turns(board, player, dice);
  phase = player === HUMAN ? 'move' : 'computer';
  render(true);
  if (player === COMPUTER) {
    const line = choose(board, player, candidates) || [];
    later(() => runBot(line), line.length ? 650 : 1100);
  }
}

function runBot(line) {
  if (actions.length < line.length) {
    const step = line[actions.length];
    play(step);
    later(() => runBot(line), 510);
    return;
  }
  const note = line.length ? line.map(asHuman).join(' · ') : 'No legal move';
  lastTurn = 'Computer  ' + note;
  phase = 'roll';
  checkFinish();
  render();
}

function checkFinish() {
  if (result(board,player)) {
    winner = player;
    phase = 'over';
  }
}

function confirm() {
  if (phase === 'opening') {
    const first = opening();
    startTurn(first.player, first.dice, true);
  } else if (phase === 'roll') {
    startTurn(HUMAN, roll());
  } else if (phase === 'move' && !nextSteps().length) {
    checkFinish();
    if (phase === 'over') render();
    else startTurn(COMPUTER, roll());
  } else if (phase === 'over') begin();
}

// A choice is available only if every already played step is a prefix of a
// legal full turn. The same destination may consume two different bear-off
// dice. Prefer the exact number when moving directly on the board.
function nextSteps() {
  if (phase !== 'move') return [];
  const available = new Map();
  for (const line of candidates) {
    if (!actions.every((step, i) => line[i] === step ||
      (line[i].from === step.from && line[i].die === step.die))) continue;
    const step = line[actions.length];
    if (step) available.set(step.from * 10 + step.die, step);
  }
  return [...available.values()].sort((a,b) => (b.from - a.from) || (a.die - b.die));
}

function surface(side, point) {
  if (point === OFF) return scores[side].querySelector('.off');
  if (side === HUMAN) return points[point];
  return point === BAR ? remoteBar : points[BAR-point];
}

// Move the newly rendered checker from the old one’s screen position.
// The game state is already final, so a quick undo never waits on motion.
function glide(rect, host) {
  if (!rect) return;
  const checker = host.querySelector('.disc:last-child');
  if (!checker) {
    host.animate([{transform:'scale(1.08)'},{transform:'none'}], {duration:180});
    return;
  }
  const end = checker.getBoundingClientRect();
  const dx = rect.left - end.left;
  const dy = rect.top - end.top;
  checker.animate([
    {transform:'translate(' + dx + 'px,' + dy + 'px)', zIndex:3},
    {transform:'none', zIndex:3}
  ], {duration: player === COMPUTER ? 260 : 165, easing:'cubic-bezier(.22,.7,.27,1)'});
}

function play(step) {
  const hit = step.to > OFF && board[1-player][BAR-step.to] === 1;
  const destination = surface(player, step.to);
  const animate = !prefersQuiet.matches && typeof destination.animate === 'function';
  const startRect = animate && !(player === HUMAN && dragEnded) &&
    surface(player, step.from).querySelector('.disc:last-child')?.getBoundingClientRect();
  const hitRect = animate && hit && destination.querySelector('.disc')?.getBoundingClientRect();
  actions.push(step);
  board = move(board, player, step);
  picked = null;
  lastStep = {...step, hit};
  render();
  glide(startRect, destination);
  glide(hitRect, surface(1-player, BAR));
}

function undo() {
  if (phase !== 'move' || !actions.length) return;
  actions.pop();
  picked = null;
  lastStep = actions.at(-1);
  board = actions.reduce((b, step) => move(b, HUMAN, step), original);
  render();
}

function select(n, keyboard = false) {
  const steps = nextSteps();
  if (!steps.length) return;
  const target = steps.find(step => step.from === picked && step.to === n);
  if (target) play(target);
  else {
    picked = picked !== n && steps.some(step => step.from === n) ? n : null;
    render();
  }
  if (keyboard) {
    const focus = table.querySelector('.target') || document.querySelector('.off.target') ||
      table.querySelector('.source') || $('primary');
    focus.focus({preventScroll:true});
  }
}

function showMoves() {
  const steps = nextSteps();
  if (!steps.length || modal()) return;
  const choices = $('choices');
  choices.replaceChildren();
  for (const step of steps) {
    const button = document.createElement('button');
    const die = document.createElement('span');
    die.className = 'choices-label';
    die.textContent = 'Die ' + step.die;
    button.className = 'outline';
    button.append(describe(step), die);
    button.addEventListener('click', () => {
      $('options').close();
      play(step);
      if (!nextSteps().length) $('primary').focus({preventScroll:true});
    });
    choices.append(button);
  }
  $('options').showModal();
}

function paintStack(host, count, color) {
  const key = count + ':' + color;
  if (host.dataset.stack === key) return;
  host.dataset.stack = key;
  const stack = document.createElement('span');
  stack.className = 'stack';
  for (let i = 0; i < Math.min(count,5); i++) {
    const disc = document.createElement('span');
    disc.className = 'disc ' + colors[color];
    if (i === 4 && count > 5) {
      const badge = document.createElement('b');
      badge.textContent = count;
      disc.append(badge);
    }
    stack.append(disc);
  }
  host.querySelector('.stack')?.remove();
  host.append(stack);
}

function drawBoard(steps) {
  for (let n = 0; n <= BAR; n++) {
    const point = points[n];
    const own = board[HUMAN][n], other = n && n < BAR ? board[COMPUTER][BAR-n] : 0;
    if (n) paintStack(point, own + other, own ? HUMAN : COMPUTER);
    const source = steps.some(step => step.from === n);
    const target = steps.some(step => step.from === picked && step.to === n);
    const selected = n === picked;
    point.classList.toggle('picked', selected);
    point.classList.toggle('source', source && !selected && !target && picked === null);
    point.classList.toggle('target', target);
    point.classList.toggle('trail', Boolean(lastStep && player === COMPUTER && n && n < BAR &&
      (n === BAR - lastStep.to || n === BAR - lastStep.from)));
    point.tabIndex = source || target ? 0 : -1;
    point.setAttribute('aria-disabled', String(!source && !target));
    const label = n === OFF ? 'Bear off' : n === BAR ? 'Your bar' : 'Point ' + n;
    const contents = own ? own + ' ivory' : other ? other + ' red' : 'empty';
    const hint = target ? ', destination' : selected ? ', selected' : source ? ', can move' : '';
    point.setAttribute('aria-label', label + ', ' + contents + hint);
  }
  paintStack(remoteBar, board[COMPUTER][BAR], COMPUTER);
  remoteBar.setAttribute('aria-label', 'Computer bar, ' + board[COMPUTER][BAR] + ' red');
  for (const [side, row] of scores.entries()) {
    row.querySelector('.pips').textContent = pips(board[side]) + ' pips';
    const off = row.querySelector('.off');
    off.textContent = off.classList.contains('target') ? 'Bear off →' : board[side][OFF] + '/15 off';
  }
}

const pipsForFace = [[],[5],[1,9],[1,5,9],[1,3,7,9],[1,3,5,7,9],[1,3,4,6,7,9]];
function drawDice(fresh) {
  const rack = $('dice');
  const visible = dice.length ? expand(dice) : [5,3];
  const consumed = actions.map(step => step.die);
  rack.classList.toggle('four', visible.length === 4);
  rack.classList.remove('rolling');
  rack.replaceChildren();
  for (const [i, value] of visible.entries()) {
    const owner = openingTurn || !dice.length ? i : player;
    const die = document.createElement('span');
    die.className = 'die ' + colors[owner];
    const used = consumed.indexOf(value);
    if (used >= 0) {
      consumed.splice(used, 1);
      die.classList.add('used');
    }
    for (let slot = 1; slot <= 9; slot++) {
      const pip = document.createElement('i');
      if (pipsForFace[value].includes(slot)) pip.className = 'pip';
      die.append(pip);
    }
    rack.append(die);
  }
  rack.setAttribute('aria-label', !dice.length ? 'Two dice ready' : 'Roll ' + visible.join(', ') +
    (actions.length ? '. Used ' + actions.map(a => a.die).join(', ') : ''));
  if (fresh) rack.classList.add('rolling');
}

function render(fresh = false) {
  const steps = nextSteps();
  drawBoard(steps);
  drawDice(fresh);
  const choosing = steps.length > 0;
  const firstMove = openingTurn && !actions.length;
  let title, message, button, caption;
  let meta = round ? 'Turn ' + String(round).padStart(2, '0') : 'Ivory vs. red';
  if (phase === 'opening') {
    title = 'Opening roll';
    message = 'You play ivory. The higher die goes first and uses both numbers.';
    button = 'Roll dice';
    caption = 'Move from 24 toward 1. Bear off all 15 to win.';
  } else if (phase === 'computer') {
    title = candidates.length ? 'Computer’s turn' : 'Computer passes';
    message = !candidates.length ? 'Red has no legal moves.' :
      firstMove ? 'Red won the opening roll.' : 'Watch the red checkers move toward point 24.';
    button = 'Playing…';
    caption = actions.map(asHuman).join(' · ') || 'Red is choosing a move.';
  } else if (phase === 'roll') {
    title = 'Your roll';
    message = board[HUMAN][BAR] ? 'You were hit. Re-enter from the center bar before moving other checkers.' :
      'Roll both dice to start your next turn.';
    button = 'Roll dice';
    caption = lastTurn;
    meta = 'Last roll';
  } else if (phase === 'over') {
    title = winner === HUMAN ? 'You win!' : 'Computer wins';
    message = result(board, winner) + '. ' + (winner === HUMAN ? 'You moved all' : 'Red moved all') + ' 15 checkers off the board.';
    button = 'Play again';
    caption = 'Game over in ' + round + ' turns.';
    meta = 'Game over';
  } else if (!choosing) {
    const won = Boolean(result(board, HUMAN));
    title = !actions.length ? 'No legal moves' : won ? 'Last checker off' : 'Ready to finish?';
    message = !actions.length ? 'Your roll is blocked. Pass the dice to the computer.' :
      won ? 'Confirm your last move to finish the game.' :
      actions.length < expand(dice).length ? 'No more legal moves. End your turn or undo a step.' :
      'All dice played. End your turn or undo a step.';
    button = !actions.length ? 'Pass turn' : won ? 'Finish game' : 'End turn';
    caption = actions.map(describe).join(' · ') || 'No open destination.';
  } else {
    title = picked === BAR ? 'Re-enter' : picked !== null ? 'From point ' + picked :
      firstMove ? 'You go first' : 'Your move';
    if (picked !== null) {
      const destinations = [...new Set(steps.filter(step => step.from === picked).map(step => pointName(step.to)))];
      message = 'Choose ' + destinations.join(' or ') + '. Select the same checker again to cancel.';
    } else if (board[HUMAN][BAR]) {
      message = 'Select the ivory checker on the center bar to re-enter.';
    } else if (steps.some(step => !step.to)) {
      message = 'Choose a marked checker, then Bear off or a highlighted point.';
    } else {
      message = 'Choose a marked ivory checker and its destination, or use the move list.';
    }
    caption = actions.length ? actions.map(describe).join(' · ') + (lastStep?.hit ? ' · Hit!' : '') :
      'Your checkers move from 24 to 1.';
  }
  $('status').textContent = title;
  $('message').textContent = message;
  $('caption').textContent = caption;
  $('meta').textContent = meta;
  $('primary').hidden = choosing;
  $('primary').disabled = phase === 'computer';
  $('primary').querySelector('span').textContent = button || '';
  $('primary').querySelector('kbd').hidden = phase === 'computer';
  $('moves').hidden = !choosing;
  $('undo').hidden = phase !== 'move' || (!actions.length && !choosing);
  $('undo').disabled = !actions.length;
  $('reset').hidden = phase === 'opening';
}

for (const [point, button] of points.entries()) {
  button.addEventListener('click', e => {
    if (e.detail && dragEnded) return;
    select(point, e.detail === 0);
  });
}

let dragEnded = false;
function clearDrag() {
  if (!grabbed) return;
  grabbed.ghost?.remove();
  grabbed.point.classList.remove('dragging');
  document.querySelector('.over')?.classList.remove('over');
  grabbed = null;
}
function underPointer(e) {
  return document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-point]');
}
document.addEventListener('pointerdown', e => {
  dragEnded = false;
  if (!e.isPrimary || e.button !== 0 || modal()) return;
  const point = e.target.closest('.source, .picked');
  if (!point) return;
  grabbed = {point, x:e.clientX, y:e.clientY, id:e.pointerId};
  point.setPointerCapture(e.pointerId);
});
document.addEventListener('pointermove', e => {
  if (!grabbed || grabbed.id !== e.pointerId) return;
  const item = grabbed;
  if (!item.ghost) {
    if (Math.hypot(item.x - e.clientX, item.y - e.clientY) < 7) return;
    picked = Number(item.point.dataset.point);
    render();
    const piece = item.point.querySelector('.disc');
    if (!piece) return clearDrag();
    const ghost = document.createElement('span');
    ghost.className = 'dragghost ivory disc';
    ghost.style.width = piece.getBoundingClientRect().width + 'px';
    document.body.append(ghost);
    item.ghost = ghost;
    item.point.classList.add('dragging');
  }
  item.ghost.style.left = e.clientX + 'px';
  item.ghost.style.top = e.clientY + 'px';
  const target = underPointer(e);
  document.querySelector('.over')?.classList.remove('over');
  if (target?.classList.contains('target')) target.classList.add('over');
});
document.addEventListener('pointerup', e => {
  if (!grabbed || grabbed.id !== e.pointerId) return;
  dragEnded = Boolean(grabbed.ghost);
  const target = underPointer(e);
  clearDrag();
  if (dragEnded && target?.classList.contains('target')) select(Number(target.dataset.point));
});
document.addEventListener('pointercancel', clearDrag);
window.addEventListener('blur', clearDrag);

$('primary').addEventListener('click', confirm);
$('moves').addEventListener('click', showMoves);
$('undo').addEventListener('click', undo);
$('help').addEventListener('click', () => $('guide').showModal());
$('reset').addEventListener('click', () => {
  if (phase === 'over') return begin();
  $('restart').returnValue = 'cancel';
  $('restart').showModal();
});
$('restart').addEventListener('close', () => {
  if ($('restart').returnValue === 'reset') begin();
});

document.addEventListener('keydown', e => {
  if (modal() || e.metaKey || e.ctrlKey || e.altKey || grabbed || e.repeat) return;
  if (e.key === 'Escape') {
    picked = null;
    render();
  } else if (e.key.toLowerCase() === 'u') undo();
  else if (e.key.toLowerCase() === 'm') showMoves();
  else if (e.key === '?' && !modal()) $('guide').showModal();
  else if (e.code === 'Space' && !e.target.closest('button:not([aria-disabled=true]), a') && !$('primary').hidden) {
    e.preventDefault();
    confirm();
  } else if (e.key.startsWith('Arrow') && e.target.dataset.point) {
    e.preventDefault();
    const n = Number(e.target.dataset.point);
    let next = n;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') next = BAR - n;
    else next += (n <= 12 ? -1 : 1) * (e.key === 'ArrowRight' ? 1 : -1);
    points[next]?.focus({preventScroll: true});
  }
});

begin();
