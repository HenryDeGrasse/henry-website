// Each player's points count down toward home. The same physical point has
// complementary numbers on the two tracks. Slot zero is off, 25 is the bar.
export const HUMAN = 0, COMPUTER = 1, OFF = 0, BAR = 25;

export function start() {
  function rack() {
    const track = Array(26).fill(0);
    track[24] = 2;
    track[13] = 5;
    track[8] = 3;
    track[6] = 5;
    return track;
  }
  return [rack(), rack()];
}

export function pips(track) {
  return track.reduce((sum, count, point) => sum + count * point, 0);
}

export function roll(random = Math.random) {
  return [1 + Math.floor(random() * 6), 1 + Math.floor(random() * 6)];
}

export function opening(random = Math.random) {
  let dice;
  do { dice = roll(random); } while (dice[0] === dice[1]);
  return {dice, player: dice[0] > dice[1] ? HUMAN : COMPUTER};
}

export function expand(dice) {
  const [a, b] = dice;
  return a === b ? [a, a, a, a] : [a, b];
}

function steps(board, player, die) {
  const us = board[player], them = board[1 - player];
  let rear = BAR;
  while (rear && !us[rear]) rear--;
  const moves = [];
  // On the bar? Nothing else may move first. An oversized bear-off may
  // remove only the most distant remaining checker, and only from home.
  for (let from = rear; from >= (rear === BAR ? BAR : 1); from--) {
    if (!us[from]) continue;
    const to = Math.max(OFF, from - die);
    if (to === OFF) {
      if (rear > 6 || (die > from && from < rear)) continue;
    } else if (them[BAR - to] >= 2) continue;
    moves.push({from, to, die});
  }
  return moves;
}

// Apply only moves returned by the turn generator. Immutable boards make a
// turn easy to undo and let the computer compare possible end positions.
export function move(board, player, {from, to}) {
  const after = [board[0].slice(), board[1].slice()];
  const us = after[player], them = after[1 - player];
  us[from]--;
  if (to && them[BAR - to] === 1) {
    them[BAR - to] = 0;
    them[BAR]++;
  }
  us[to]++;
  return after;
}

// Retain every legal order of play. An apparently legal first step must be
// suppressed if it unnecessarily forfeits a die later in the same turn.
export function turns(board, player, dice) {
  let longest = 0, valid = [];
  function branch(position, left, path) {
    let canPlay = false;
    for (let i = 0; i < left.length; i++) {
      const die = left[i];
      if (left.indexOf(die) !== i) continue;
      const rest = left.slice();
      rest.splice(i, 1);
      for (const action of steps(position, player, die)) {
        canPlay = true;
        path.push(action);
        branch(move(position, player, action), rest, path);
        path.pop();
      }
    }
    if (canPlay || !path.length || path.length < longest) return;
    if (path.length > longest) { valid = []; longest = path.length; }
    valid.push(path.slice());
  }
  branch(board, expand(dice), []);
  if (longest !== 1) return valid;
  const high = Math.max(...dice);
  const larger = valid.filter(line => line[0].die === high);
  return larger.length ? larger : valid;
}

// A simple local opponent. Race when the sides have passed one another,
// otherwise favor hits and defended points while avoiding exposed singles.
function evaluate(board, player) {
  const us = board[player], them = board[1 - player];
  let score = pips(them) - pips(us) + 4 * us[OFF];
  const theirRear = them.findLastIndex(n => n > 0);
  const ourRear = us.findLastIndex(n => n > 0);
  if (theirRear + ourRear < BAR) return score - 0.2 * ourRear;
  let run = 0;
  for (let i = 1; i <= 24; i++) {
    if (us[i] >= 2) {
      run++;
      score += (i <= 6 ? 3.7 : 1.1) + Math.min(4, run - 1);
    } else {
      run = 0;
      if (us[i] !== 1 || theirRear <= BAR - i) continue;
      for (let distance = 1; distance <= 6 && distance <= i; distance++) {
        if (them[BAR - i + distance]) score -= 1.2 + (BAR - i) / 11;
      }
    }
  }
  return score + 4 * them[BAR];
}

export function choose(board, player, lines) {
  let best = null, grade = -Infinity;
  for (const line of lines) {
    const end = line.reduce((position, action) => move(position, player, action), board);
    const score = evaluate(end, player);
    if (score > grade) { best = line; grade = score; }
  }
  return best;
}

export function result(board, player) {
  if (board[player][OFF] !== 15) return null;
  const loser = board[1 - player];
  if (loser[OFF]) return 'Single';
  return loser.slice(19).some(Boolean) ? 'Backgammon' : 'Gammon';
}
