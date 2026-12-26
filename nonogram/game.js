'use strict';
/*
 * SPDX-License-Identifier: GPL-3.0-only
 * Based on Modern Apps by Vayun Mathur, https://github.com/vayun-mathur/Modern-Apps
 *
 * Nonogram in the browser. No libraries; every text lives in index.html, puzzles are generated here.
 *
 * 1 Cookie   2 Puzzles   3 Rules   4 Game   5 Input   6 Pages
 */
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
/** Shows a value wherever the page has data-v="name". */
const show = (values) => {
  for (const name in values) $$(`[data-v="${name}"]`).forEach((el) => { el.textContent = values[name]; });
};

/* ---------- 1 Cookie ----------
 * One cookie, a query string: settings, counters and one board per mode (board_level, board_daily,
 * board_5x5 …) as number~hearts~marks, where number is the level, the day or the random seed.
 * Every change reads it afresh and writes it back, so two open tabs cannot undo each other.
 */
const COOKIE = 'nonogram_state';
const FOLDER = location.pathname.replace(/[^/]*$/, '');
let memory = ''; // stands in when the browser refuses cookies

function readCookie() {
  const found = document.cookie.split('; ').find((c) => c.startsWith(COOKIE + '='));
  return found ? found.slice(COOKIE.length + 1) : memory;
}
function writeCookie(value) {
  memory = value;
  document.cookie = `${COOKIE}=${value}; path=${FOLDER}; max-age=34560000; samesite=lax${location.protocol === 'https:' ? '; secure' : ''}`;
}
const getState = () => Object.fromEntries(new URLSearchParams(readCookie()));
const setState = (changes) => writeCookie(new URLSearchParams({ ...getState(), ...changes }).toString());
const count = (name) => setState({ [name]: +(getState()[name] || 0) + 1 });

/** Numbers 0–3, three per character. Trailing zeros are dropped and read back as missing. */
const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function squeeze(numbers) {
  let text = '';
  for (let i = 0; i < numbers.length; i += 3) {
    text += DIGITS[(numbers[i] || 0) + (numbers[i + 1] || 0) * 4 + (numbers[i + 2] || 0) * 16];
  }
  return text.replace(/A+$/, '');
}
const expand = (text) => [...text].map((c) => DIGITS.indexOf(c)).flatMap((v) => [v & 3, v >> 2 & 3, v >> 4]);

/* ---------- 2 Puzzles ---------- */

/** Kotlin's seeded Random, so that levels and daily puzzles are the same ones the app shows. */
function kotlinRandom(seed) {
  let [x, y, z, w, v, sum] = [seed | 0, 0, 0, 0, ~seed, seed << 10];
  const next = () => {
    let t = x ^ (x >>> 2);
    [x, y, z, w] = [y, z, w, v];
    t = t ^ (t << 1) ^ v ^ (v << 4);
    v = t;
    sum = (sum + 362437) | 0;
    return (t + sum) | 0;
  };
  for (let i = 0; i < 64; i++) next();
  return () => ((next() >>> 6) * 0x8000000 + (next() >>> 5)) / 0x20000000000000;
}

/** Days since 1970 on the player's own calendar. */
const today = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);
const sizeOf = (level) => (level <= 8 ? 5 : level <= 20 ? 10 : 15);

const cluesOf = (line) => (line.map(Number).join('').match(/1+/g) || []).map((run) => run.length);
const rowOf = (n, i) => Array.from({ length: n }, (_, k) => i * n + k);
const colOf = (n, i) => Array.from({ length: n }, (_, k) => k * n + i);

/** The puzzle of a seed: random pictures until one can be solved by logic alone. */
function makePuzzle(n, seed) {
  const lines = [...Array(n).keys()].flatMap((i) => [rowOf(n, i), colOf(n, i)]);
  for (let round = 0; ; round++) {
    const random = kotlinRandom(seed + round * 1000003);
    for (let attempt = 0; attempt < 60; attempt++) {
      const picture = Array.from({ length: n * n }, () => random() < 0.55);
      const clues = lines.map((cells) => cluesOf(cells.map((c) => picture[c])));
      if (picture.includes(true) && isSolvable(n, lines, clues)) {
        return { n, picture, rows: clues.filter((_, i) => i % 2 === 0), cols: clues.filter((_, i) => i % 2) };
      }
    }
  }
}

/** Works through all lines, noting what every possible arrangement agrees on, until nothing is new. */
function isSolvable(n, lines, clues) {
  const known = Array(n * n).fill(undefined); // then true (filled) or false (empty)
  for (let changed = true; changed;) {
    changed = false;
    lines.forEach((cells, i) => {
      const [always, ever] = arrangements(cells.map((c) => known[c]), clues[i]);
      cells.forEach((c, k) => {
        if (known[c] !== undefined) return;
        if (always >> k & 1) known[c] = true;
        else if (!(ever >> k & 1)) known[c] = false;
        else return;
        changed = true;
      });
    });
  }
  return !known.includes(undefined);
}

/** Bit masks of the cells filled in all, and in any, of the ways to lay the clues into a line. */
function arrangements(line, clues) {
  let always = -1;
  let ever = 0;
  const place = (clue, from, mask) => {
    if (clue === clues.length) {
      if (line.includes(true, from)) return;
      always &= mask;
      ever |= mask;
      return;
    }
    const length = clues[clue];
    const room = clues.slice(clue).reduce((sum, c) => sum + c + 1, -1);
    for (let start = from; start + room <= line.length; start++) {
      if (!line.slice(start, start + length).includes(false) && line[start + length] !== true) {
        place(clue + 1, start + length + 1, mask | ((1 << length) - 1) << start);
      }
      if (line[start] === true) return; // it would be left in a gap
    }
  };
  place(0, 0, 0);
  return [always, ever];
}

/* ---------- 3 Rules ----------
 * A board is { marks, hearts }, never changed in place. A stroke is one finger from down to up.
 */
const [BLANK, FILL, CROSS, WRONG] = [0, 1, 2, 3];
const HEARTS = 3;

const isWon = (puzzle, board) => puzzle.picture.every((filled, i) => !filled || board.marks[i] === FILL);
const isOver = (puzzle, board) => board.hearts <= 0 || isWon(puzzle, board);
const withMark = (board, i, mark) => ({ ...board, marks: board.marks.map((old, k) => (k === i ? mark : old)) });

/** Handles one cell of a stroke. The first cell that takes input decides what the stroke does. */
function visit(puzzle, board, stroke, i) {
  if (stroke.stopped || stroke.seen.has(i)) return board;
  stroke.seen.add(i);
  const mark = board.marks[i];
  const first = !stroke.action;
  if (mark === FILL || mark === WRONG) return board;
  if (first) stroke.action = stroke.fills ? 'fill' : mark === CROSS ? 'clear' : 'cross';
  let next = board;
  if (isOver(puzzle, board)) return board;
  // After the first cell a filling stroke spares crosses: the player's note protects its cell.
  if (stroke.action === 'fill' && (first || mark === BLANK)) {
    if (puzzle.picture[i]) next = withMark(board, i, FILL);
    else next = { ...withMark(board, i, WRONG), hearts: board.hearts - 1 };
  }
  if (stroke.action === 'cross' && mark === BLANK) next = withMark(board, i, CROSS);
  if (stroke.action === 'clear' && mark === CROSS) next = withMark(board, i, BLANK);
  // One stroke costs one heart at most.
  stroke.stopped = next.hearts < board.hearts || isOver(puzzle, next);
  return next;
}

const newStroke = (start, fills) => ({ start, fills, head: start, seen: new Set() });

/** Moves a stroke on to another cell, along the row or column it took at its first step. */
function extend(puzzle, board, stroke, i) {
  const { n } = puzzle;
  if (stroke.stopped || (i === stroke.start && !stroke.axis)) return board;
  const [row, col] = [Math.floor(stroke.start / n), stroke.start % n];
  const [toRow, toCol] = [Math.floor(i / n), i % n];
  stroke.axis = stroke.axis || (Math.abs(toCol - col) >= Math.abs(toRow - row) ? 'row' : 'col');
  const target = stroke.axis === 'row' ? row * n + toCol : toRow * n + col;
  const step = Math.sign(target - stroke.head) * (stroke.axis === 'row' ? 1 : n);
  let next = board;
  while (stroke.head !== target && !stroke.stopped) {
    stroke.head += step;
    next = visit(puzzle, next, stroke, stroke.head);
  }
  return next;
}

/** Undo gives marks back, but neither hearts nor the blanks a mistake revealed. */
const undone = (board, before) => ({ ...board, marks: board.marks.map((m, i) => (m === WRONG ? WRONG : before.marks[i])) });
/** Whether there is anything to undo: a mistake on a blank cell alone is not. */
const worthUndo = (before, after) => before.marks.some((m, i) => m !== after.marks[i] && !(m === BLANK && after.marks[i] === WRONG));

/* ---------- 4 Game ---------- */

const MODES = ['level', 'daily', '5x5', '10x10', '15x15'];
let game = null; // { mode, number, puzzle, board, history }

function openGame(mode) {
  const state = getState();
  const random = mode.includes('x');
  let [number, hearts, marks] = (state['board_' + mode] || '').split('~');
  if (mode === 'level' && number !== (state.level || '1')) [number, hearts, marks] = [state.level || '1', HEARTS, ''];
  if (mode === 'daily' && number !== String(today())) [number, hearts, marks] = [today(), HEARTS, ''];
  if (random && !number) [number, hearts, marks] = [Math.floor(Math.random() * 0x7fffffff), HEARTS, ''];
  number = +number;
  if (!game || game.mode !== mode || game.number !== number) {
    const n = random ? parseInt(mode, 10) : mode === 'daily' ? 10 : sizeOf(number);
    const puzzle = makePuzzle(n, mode === 'daily' ? 1100000000 + number : number);
    const saved = expand(marks);
    game = { mode, number, puzzle, history: [], board: { hearts: +hearts, marks: puzzle.picture.map((_, i) => saved[i] || 0) } };
    drawBoard();
  }
  setState({ mode });
  if (random) save(); // the seed, so that reloading the page brings the same puzzle back
  $$('#modes a').forEach((a) => (a.hash === '#' + mode ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  refresh();
}

const save = () => setState({ ['board_' + game.mode]: [game.number, game.board.hearts, squeeze(game.board.marks)].join('~') });

function drawBoard() {
  const { n, rows, cols } = game.puzzle;
  const list = (clues) => clues.map((line) => `<div>${(line.length ? line : [0]).map((c) => `<i${c ? '' : ' class="zero"'}>${c}</i>`).join('')}</div>`).join('');
  const longest = (clues) => Math.max(1, ...clues.map((line) => line.length));
  const style = $('#board').style;
  style.setProperty('--n', n);
  style.setProperty('--rc', longest(rows));
  style.setProperty('--cc', longest(cols));
  $('#rows').innerHTML = list(rows);
  $('#cols').innerHTML = list(cols);
  $('#cells').innerHTML = '<button></button>'.repeat(n * n);
}

function refresh() {
  const { mode, number, puzzle, board, history } = game;
  const won = isWon(puzzle, board);
  const failed = !won && board.hearts <= 0;
  const state = getState();
  [...$('#cells').children].forEach((cell, i) => {
    const mark = board.marks[i];
    const name = ['', 'fill', 'cross', 'wrong'][mark];
    if (cell.className !== name) cell.className = name;
    cell.setAttribute('aria-label', `${Math.floor(i / puzzle.n) + 1}, ${i % puzzle.n + 1}: ${['–', '■', '×', '× !'][mark]}`);
  });
  $('#game').className = [mode.includes('x') ? 'random' : mode, won && 'won', failed && 'failed', board.marks.some(Boolean) && 'begun'].filter(Boolean).join(' ');
  [...$('#hearts').children].forEach((heart, i) => heart.classList.toggle('lost', i >= board.hearts));
  $('#hearts').setAttribute('aria-label', `♥ ${board.hearts}/${HEARTS}`);
  $('#undo').hidden = state.undo === '0';
  $('#undo').disabled = !history.length;
  $('#restart').disabled = !board.marks.some(Boolean);
  $$('#mark input').forEach((input) => {
    input.checked = input.value === (state.mark || 'fill');
    input.parentElement.classList.toggle('on', input.checked);
  });
  show({ level: number, streak: +state.lastday >= today() - 1 ? state.streak : 0 });
}

function setBoard(board) {
  if (board === game.board) return;
  const winning = isWon(game.puzzle, board) && !isWon(game.puzzle, game.board);
  game.board = board;
  save();
  if (winning) win();
  refresh();
}

function win() {
  const { mode, number, puzzle, board } = game;
  const state = getState();
  if (mode.includes('x')) {
    count('random');
    count('r' + puzzle.n);
  } else {
    count('solved');
  }
  if (puzzle.n === 15) setState({ big: 1 });
  if (board.hearts === HEARTS) setState({ flawless: 1 });
  if (mode === 'daily' && +state.lastday !== number) {
    const streak = +state.lastday === number - 1 ? +state.streak + 1 : 1;
    setState({ daily: 1, lastday: number, streak, beststreak: Math.max(streak, +(state.beststreak || 0)) });
  }
  checkAwards();
}

function startOver() {
  game.history = [];
  setBoard({ hearts: HEARTS, marks: game.puzzle.picture.map(() => BLANK) });
}

function nextPuzzle() {
  if (game.mode === 'level') setState({ level: game.number + 1 });
  else setState({ ['board_' + game.mode]: '' });
  openGame(game.mode);
}

/** Marks what has been reached and announces what is new. Reached ones are kept, as positions in the list. */
function checkAwards() {
  const now = getState();
  now.total = +(now.solved || 0) + +(now.random || 0);
  const had = (now.awards || '').split(' ').filter(Boolean);
  const got = [...had];
  $$('#awards li').forEach((item, i) => {
    const goal = +item.dataset.goal;
    const amount = Math.min(goal, +(now[item.dataset.stat] || 0));
    if (amount >= goal && !got.includes(String(i))) {
      got.push(String(i));
      toast($('#msg-award').innerHTML + item.querySelector('b').outerHTML);
    }
    item.classList.toggle('got', got.includes(String(i)));
    if (goal > 1) {
      if (!item.querySelector('progress')) item.insertAdjacentHTML('beforeend', `<progress max="${goal}"></progress><small></small>`);
      item.querySelector('progress').value = amount;
      item.lastElementChild.textContent = `${amount} / ${goal}`;
    }
  });
  if (got.length > had.length) setState({ awards: got.join(' ') });
}

function toast(html) {
  const box = document.createElement('div');
  box.innerHTML = html;
  box.addEventListener('animationend', () => box.remove());
  $('#toast').append(box);
}

/* ---------- 5 Input ----------
 * Tap or drag: the chosen mark. Long press or right button: the other one, and it can be dragged too.
 */
const cells = $('#cells');
let press = null; // { id, x, y, cell, timer, stroke, before }

function cellAt(event) {
  const box = cells.getBoundingClientRect();
  const { n } = game.puzzle;
  const line = (at, size) => Math.min(n - 1, Math.max(0, Math.floor(at / size * n)));
  return line(event.clientY - box.top, box.height) * n + line(event.clientX - box.left, box.width);
}

function begin(other) {
  clearTimeout(press.timer);
  press.before = game.board;
  press.stroke = newStroke(press.cell, (getState().mark !== 'cross') !== other);
  setBoard(visit(game.puzzle, game.board, press.stroke, press.cell));
}

function finish() {
  if (!press) return;
  clearTimeout(press.timer);
  if (press.stroke && worthUndo(press.before, game.board)) {
    game.history = [...game.history, press.before].slice(-100);
    refresh();
  }
  press = null;
}

cells.addEventListener('pointerdown', (event) => {
  // A second finger means zooming, not marking.
  if (press) return finish();
  if (!event.isPrimary || event.button === 1 || isOver(game.puzzle, game.board)) return;
  press = { id: event.pointerId, x: event.clientX, y: event.clientY, cell: cellAt(event) };
  cells.setPointerCapture(event.pointerId);
  if (event.button === 2) begin(true);
  else press.timer = setTimeout(() => { begin(true); if (navigator.vibrate) navigator.vibrate(20); }, 450);
});
cells.addEventListener('pointermove', (event) => {
  if (!press || event.pointerId !== press.id) return;
  if (!press.stroke && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8) begin(false);
  if (press.stroke) setBoard(extend(game.puzzle, game.board, press.stroke, cellAt(event)));
});
cells.addEventListener('pointerup', (event) => {
  if (!press || event.pointerId !== press.id) return;
  if (!press.stroke) begin(false);
  finish();
});
cells.addEventListener('pointercancel', finish);
cells.addEventListener('contextmenu', (event) => event.preventDefault());
// Keyboard and screen readers click without a pointer.
cells.addEventListener('click', (event) => {
  if (event.detail || !event.target.matches('button')) return;
  press = { cell: [...cells.children].indexOf(event.target) };
  begin(false);
  finish();
});

$('#mark').addEventListener('change', (event) => { setState({ mark: event.target.value }); refresh(); });
$('#undo').addEventListener('click', () => { setBoard(undone(game.board, game.history.pop())); refresh(); });
$('#restart').addEventListener('click', () => { $('#ask').returnValue = ''; $('#ask').showModal(); });
$('#ask').addEventListener('close', () => { if ($('#ask').returnValue === 'yes') startOver(); });
$('#retry').addEventListener('click', startOver);
$('#next').addEventListener('click', nextPuzzle);

/* ---------- 6 Pages ----------
 * #level, #daily, #5x5, #10x10, #15x15   a puzzle; without anything, the mode played last
 * #settings, #awards
 */
function openPage() {
  finish();
  const page = location.hash.slice(1);
  const name = ['settings', 'awards'].includes(page) ? page : 'game';
  const mode = [page, getState().mode, 'level'].find((m) => MODES.includes(m));
  if (name === 'game') openGame(mode);
  if (name === 'settings') showSettings();
  if (name === 'awards') checkAwards();
  $$('main > section').forEach((section) => { section.hidden = section.id !== name; });
  document.body.classList.toggle('playing', name === 'game');
  $('#back').hidden = name === 'game';
  $('#back').href = '#' + mode;
  scrollTo(0, 0);
}

function showSettings() {
  const form = $('#options').elements;
  form.lang.value = document.documentElement.lang;
  form.undo.checked = getState().undo !== '0';
  $('#code').value = btoa('nonogram1|' + readCookie());
}
$('#options').addEventListener('change', ({ target }) => {
  setState({ [target.name]: target.type === 'checkbox' ? +target.checked : target.value });
  setLanguage();
  showSettings();
});
$('#copy').addEventListener('click', () => {
  $('#code').select();
  const copied = () => toast($('#msg-copied').innerHTML);
  if (navigator.clipboard) navigator.clipboard.writeText($('#code').value).then(copied, () => {});
  else if (document.execCommand('copy')) copied();
});
$('#restore').addEventListener('submit', (event) => {
  event.preventDefault();
  let parts = [];
  try { parts = atob(event.target.elements.code.value.trim()).split('|'); } catch (error) { /* not a code */ }
  if (parts[0] !== 'nonogram1' || parts.length !== 2 || /[;\s]/.test(parts[1])) return toast($('#msg-badcode').innerHTML);
  writeCookie(parts[1]);
  game = null;
  event.target.reset();
  setLanguage();
  showSettings();
  toast($('#msg-restored').innerHTML);
});

const setLanguage = () => {
  document.documentElement.lang = getState().lang || (navigator.language.startsWith('de') ? 'de' : 'en');
};

// Writing the cookie again on every visit starts its lifetime anew.
writeCookie(readCookie());
$('#nocookie').hidden = document.cookie.includes(COOKIE + '=');
setLanguage();
addEventListener('hashchange', openPage);
// Back after midnight: today's puzzle is a different one now.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && game && game.mode === 'daily' && game.number !== today() && !$('#game').hidden) openPage();
});
openPage();
