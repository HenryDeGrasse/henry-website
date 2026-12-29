import assert from 'node:assert/strict';
import {test} from 'node:test';
import {start, pips, move, expand, turns, opening, roll, choose, result} from '../../public/play/rules.js';

const rack = points => Object.assign(Array(26).fill(0), points);
const make = (one, two) => [rack(one), rack(two)];
const moveText = ({from, to, die}) => [from, to, die].join('/');
const beginnings = lines => [...new Set(lines.map(line => moveText(line[0])))].sort();
function diceStream(seed) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / (2 ** 32));
}
function checkBoard(board) {
  for (const track of board) {
    assert.equal(track.reduce((a,b) => a+b), 15);
    assert.ok(track.every(n => Number.isInteger(n) && n >= 0));
  }
  for (let point = 1; point <= 24; point++) {
    assert.equal(board[0][point] * board[1][25-point], 0, 'No opposing stacks may occupy the same point.');
  }
}

test('opening setup, tied dice, opposite seats, and doubles', () => {
  const b = start();
  assert.equal(pips(b[0]), 167);
  checkBoard(b);
  const rolls = [.12, .12, .67, .17, .01, .99];
  assert.deepEqual(opening(() => rolls.shift()), {dice:[5,2], player:0});
  assert.deepEqual(opening(() => rolls.shift()), {dice:[1,6], player:1});
  assert.deepEqual(expand([5,5]), [5,5,5,5]);
  assert.ok(turns(b, 1, [3,3]).every(line => line.length === 4));
  assert.equal(turns(b, 0, [3,1]).length, turns(b, 1, [1,3]).length);
});

test('a checker on the bar must enter first, a blocked bar forces a pass', () => {
  const b = make({25:1, 8:14}, {2:2,5:2,6:11});
  assert.deepEqual(turns(b, 0, [2,5]), []);
  assert.deepEqual(beginnings(turns(b,0,[1,5])), ['25/24/1']);
  const more = make({25:2, 8:13}, {6:15});
  for (const line of turns(more,0,[1,3])) {
    assert.deepEqual(line.map(step => step.from), [25,25]);
  }
});

test('a hit sends the blot to the bar without modifying the previous board', () => {
  const b = make({8:15}, {20:1, 22:14});
  const prior = JSON.stringify(b);
  const hit = turns(b, 0, [3,5])[0][0];
  assert.equal(moveText(hit), '8/5/3');
  const after = move(b,0,hit);
  assert.equal(JSON.stringify(b), prior);
  assert.equal(after[1][25], 1);
  assert.equal(after[1][20], 0);
  checkBoard(after);
});

test('maximum use takes priority, even when the higher die would be legal first', () => {
  const b = make({2:1, 0:14}, {8:15});
  assert.deepEqual(beginnings(turns(b,0,[1,2])), ['2/1/1']);
  assert.deepEqual(turns(b,0,[1,2])[0].map(moveText), ['2/1/1','1/0/2']);
  const bar = make({25:1,0:14}, {7:2, 12:13});
  assert.deepEqual(beginnings(turns(bar,0,[1,6])),['25/19/6']);
});

test('cannot bear off outside home, exceed a lower point, or forfeit the larger die', () => {
  const outside = make({4:14, 10:1}, {14:15});
  assert.ok(turns(outside,0,[6,4]).every(line => line[0].to > 0));
  const home = make({2:14,5:1}, {14:15});
  assert.deepEqual(beginnings(turns(home,0,[6,6])), ['5/0/6']);
  assert.ok(beginnings(turns(home,0,[2,5])).includes('2/0/2'));
  const last = make({0:14,1:1}, {2:15});
  assert.deepEqual(turns(last,0,[2,6]).map(line => line.map(moveText)), [['1/0/6']]);
  assert.deepEqual(turns(last,0,[6,6]).map(line => line.map(moveText)), [['1/0/6']]);
});

test('finishing distinguishes singles, gammons and backgammons', () => {
  assert.equal(result(start(),0), null);
  assert.equal(result(make({0:15},{0:1,25:14}),0), 'Single');
  assert.equal(result(make({0:15},{18:15}),0), 'Gammon');
  assert.equal(result(make({0:15},{19:15}),0), 'Backgammon');
  assert.equal(result(make({25:15},{0:15}),1), 'Backgammon');
});

test('all opening rolls are symmetric, including doubles', () => {
  const b = start();
  for(let a=1;a<=6;a++) for(let d=1;d<=6;d++) {
    const lines = turns(b,0,[a,d]);
    assert.ok(lines.length > 0);
    assert.deepEqual(turns(b,1,[a,d]), lines);
    assert.ok(lines.every(line => line.length === expand([a,d]).length));
    assert.equal(new Set(lines.map(line=>line.map(moveText).join(' '))).size, lines.length);
  }
});

test('100 complete seeded games preserve all checkers, dice and hit rules', () => {
  const rng = diceStream(8675309);
  let hits = 0, passes = 0, rounds = 0, won = [0,0];
  for(let game=0;game<100;game++) {
    let b = start();
    let {dice, player} = opening(rng);
    for (let turn=0;turn<1000;turn++){
      rounds++;
      const lines = turns(b, player, dice);
      if(!lines.length) passes++;
      const diceLeft = expand(dice);
      const line = (player === game%2 ? choose(b,player,lines) : lines[Math.floor(rng()*lines.length)]) ?? [];
      assert.equal(line.length,lines.length ? lines[0].length : 0);
      for (const step of line) {
        const {from,to,die} = step;
        const index = diceLeft.indexOf(die);
        assert.ok(index>=0);
        diceLeft.splice(index,1);
        assert.ok(b[player][from] > 0);
        if (b[player][25]) assert.equal(from,25);
        if (to === 0) {
          assert.ok(!b[player].slice(7).some(Boolean));
          if (die>from) assert.ok(!b[player].slice(from+1).some(Boolean));
        } else {
          assert.ok(b[1-player][25-to] < 2);
          if(b[1-player][25-to]) hits++;
        }
        const before = pips(b[player]);
        b = move(b,player,step);
        checkBoard(b);
        assert.equal(pips(b[player]), before - Math.min(from, die));
      }
      if (result(b,player)) {won[player]++; break;}
      player = 1-player;
      dice = roll(rng);
    }
  }
  assert.ok(hits>0 && passes>0);
  assert.equal(won[0]+won[1],100);
  console.log({rounds,hits,passes,won});
});
