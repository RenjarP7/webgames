'use strict';
/*
 * SPDX-License-Identifier: GPL-3.0-only
 * Based on Modern Apps by Vayun Mathur, https://github.com/vayun-mathur/Modern-Apps
 *
 * Pipes in the browser. No libraries; every text lives in index.html, every level in levels/*.txt.
 *
 * 1 Cookies   2 Levels   3 Rules   4 Drawing   5 Game   6 Pages
 */
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
/** Shows a value wherever the page has data-v="name". */
const show = (values) => {
  for (const name in values) $$(`[data-v="${name}"]`).forEach((el) => { el.textContent = values[name]; });
};

/* ---------- 1 Cookies ----------
 * pipes_state   settings and counters, as a query string
 * pipes_done    pack~levels.pack~levels…  one base-4 digit per level, see below
 * pipes_boards  key~moves~lines.…         unfinished boards, latest first
 * Every change reads the cookie afresh and writes it back, so two open tabs cannot undo each other.
 */
const NAMES = ['pipes_state', 'pipes_done', 'pipes_boards'];
const FOLDER = location.pathname.replace(/[^/]*$/, '');
const MAX_BOARDS = 2500; // characters, so that all three together stay well below the 8 KB servers accept
const memory = {}; // stands in when the browser refuses cookies

function readCookie(name) {
  const found = document.cookie.split('; ').find((c) => c.startsWith(name + '='));
  return found ? found.slice(name.length + 1) : memory[name] || '';
}

function writeCookie(name, value) {
  memory[name] = value;
  document.cookie = `${name}=${value}; path=${FOLDER}; max-age=34560000; samesite=lax${location.protocol === 'https:' ? '; secure' : ''}`;
}

const getState = () => Object.fromEntries(new URLSearchParams(readCookie('pipes_state')));
const setState = (changes) => writeCookie('pipes_state', new URLSearchParams({ ...getState(), ...changes }).toString());
const count = (name) => setState({ [name]: +(getState()[name] || 0) + 1 });

/** Numbers 0–3, three per character. Trailing zeros are dropped and read back as missing. */
const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const value = (char) => DIGITS.indexOf(char);
function squeeze(numbers) {
  let text = '';
  for (let i = 0; i < numbers.length; i += 3) {
    text += DIGITS[(numbers[i] || 0) + (numbers[i + 1] || 0) * 4 + (numbers[i + 2] || 0) * 16];
  }
  return text.replace(/A+$/, '');
}
const expand = (text) => [...text].flatMap((c) => [value(c) & 3, value(c) >> 2 & 3, value(c) >> 4]);

/** Results per pack. 0 open, 1 solved at par, 2 one move over, 3 two or more over. */
const getDone = () => Object.fromEntries(readCookie('pipes_done').split('.').filter(Boolean).map((part) => {
  const [pack, levels] = part.split('~');
  return [pack, expand(levels)];
}));
const better = (old, now) => (old ? Math.min(old, now) : now);

function saveDone(pack, index, result) {
  const done = getDone();
  const levels = done[pack] || [];
  for (let i = levels.length; i < index; i++) levels[i] = 0;
  levels[index] = better(levels[index], result);
  done[pack] = levels;
  writeCookie('pipes_done', Object.entries(done).map(([name, list]) => `${name}~${squeeze(list)}`).join('.'));
}

const getBoards = () => readCookie('pipes_boards').split('.').filter(Boolean).map((entry) => entry.split('~'));

/** Puts one board first (or forgets it, without lines) and drops the oldest ones that no longer fit. */
function saveBoard(key, moves, lines) {
  const entries = getBoards().filter((entry) => entry[0] !== key);
  if (lines) entries.unshift([key, moves, lines]);
  while (entries.join('~').length > MAX_BOARDS) entries.pop();
  writeCookie('pipes_boards', entries.map((entry) => entry.join('~')).join('.'));
}

/* ---------- 2 Levels ---------- */

/** The packs, in play order, exactly as the page lists them. */
const PACKS = Object.fromEntries($$('.packs a').map((link) => [link.hash.slice(1), {
  link, size: +link.dataset.n, rows: +link.dataset.rows, daily: 'daily' in link.dataset,
}]));
const files = {};
function loadPack(name) {
  files[name] = files[name] || fetch(`levels/${name}.txt`)
    .then((reply) => (reply.ok ? reply.text() : Promise.reject(reply.status)))
    .then((text) => text.trim().split('\n'))
    .catch((error) => { delete files[name]; throw error; });
  return files[name];
}
const loadLevel = async (pack, index) => readLevel((await loadPack(pack))[index]);

const SQUARE = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const HEX = [ // even rows, odd rows
  [[-1, -1], [-1, 0], [0, -1], [0, 1], [1, -1], [1, 0]],
  [[-1, 0], [-1, 1], [0, -1], [0, 1], [1, 0], [1, 1]],
];

/** One line of a level file (format: make_levels.py). A cell is the number row * cols + column. */
function readLevel(line) {
  const [size, dotText, ...extras] = line.split(' ');
  const rows = value(size[0]);
  const cols = value(size[1]);
  const cellsIn = (text) => (text.match(/../g) || []).map((c) => value(c[0]) * cols + value(c[1]));
  const extra = (letter) => cellsIn((extras.find((e) => e[0] === letter) || ' ').slice(1));
  const hex = extras.includes('h');
  const missing = new Set(extra('x'));
  const cells = [...Array(rows * cols).keys()].filter((c) => !missing.has(c));
  const inside = new Set(cells);
  const row = (c) => Math.floor(c / cols);
  const col = (c) => c % cols;

  const next = new Map(cells.map((c) => [c, (hex ? HEX[row(c) % 2] : SQUARE)
    .filter(([dr, dc]) => col(c) + dc >= 0 && col(c) + dc < cols)
    .map(([dr, dc]) => c + dr * cols + dc).filter((n) => inside.has(n))]));
  for (const letter of ['p', 'w']) {
    const pairs = extra(letter);
    for (let i = 0; i < pairs.length; i += 2) {
      const [a, b] = [pairs[i], pairs[i + 1]];
      if (!next.get(a).includes(b)) next.get(a).push(b);
      if (!next.get(b).includes(a)) next.get(b).push(a);
    }
  }
  const dots = (dotText.includes(',') ? dotText.split(',') : dotText.match(/.{4}/g)).map(cellsIn);
  const dotColor = new Map(dots.flatMap((group, color) => group.map((c) => [c, color])));
  const center = new Map(cells.map((c) => [c, hex
    ? { x: col(c) + (row(c) % 2) / 2, y: row(c) * 0.8660254 }
    : { x: col(c), y: row(c) }]));
  return { rows, cols, row, col, cells, next, dots, dotColor, center, hex, portals: extra('p'), bridges: new Set(extra('b')) };
}

/** Kotlin's seeded Random, so that the daily puzzles are the same ones the app shows. */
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
  return (limit) => {
    if ((limit & -limit) === limit) return limit === 1 ? (next(), 0) : next() >>> (32 - Math.log2(limit));
    let bits;
    do bits = next() >>> 1; while (bits - bits % limit + limit - 1 > 0x7fffffff);
    return bits % limit;
  };
}

/** Days since 1970 on the player's own calendar. */
const today = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);

/** The five levels of a day, smallest first. */
async function dailyLevels(day) {
  const pool = Object.entries(PACKS).filter(([, pack]) => pack.daily)
    .flatMap(([name, pack]) => Array.from({ length: pack.size }, (_, index) => [name, index]));
  const random = kotlinRandom(500000000 + day);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const levels = await Promise.all(pool.slice(0, 5).map(([name, index]) => loadLevel(name, index)));
  return levels.sort((a, b) => a.cells.length - b.cells.length);
}

/* ---------- 3 Rules ----------
 * A board is { lines, owner }: each colour's cells in drawing order, and which colour holds a cell.
 * Boards are never changed in place, so undo simply goes back to an earlier one.
 */
const EMPTY = { lines: new Map(), owner: new Map() };
const last = (list) => list[list.length - 1];

const isConnected = (level, color, line) => line.length > 1 && level.dots[color].includes(line[0]) &&
  level.dots[color].includes(last(line)) && level.dots[color].every((dot) => line.includes(dot));

/** Whether the line may go on to this cell, as far as the board's shape and the dots are concerned. */
function canStep(level, color, line, cell) {
  const from = last(line);
  if (line.includes(cell) || !level.next.get(from).includes(cell)) return false;
  if (level.dotColor.has(cell) && level.dotColor.get(cell) !== color) return false;
  if (!level.bridges.has(from) || line.length < 2) return true;
  // A bridge is only crossed straight on.
  const { row, col } = level;
  if (Math.abs(row(cell) - row(from)) + Math.abs(col(cell) - col(from)) !== 1) return true;
  const before = line[line.length - 2];
  return (row(before) === row(from) && row(from) === row(cell)) || (col(before) === col(from) && col(from) === col(cell));
}

/** The line after the finger enters a cell: cut back, one step on, or two steps around a corner. */
function extendLine(level, owner, color, line, cell, cutting) {
  if (isConnected(level, color, line)) return line;
  const at = line.indexOf(cell);
  if (at >= 0) return line.slice(0, at + 1);
  // 0 free, 1 would cut another line, undefined closed
  const cost = (c) => {
    const free = !owner.has(c) || owner.get(c) === color;
    if (cutting) return free ? 0 : 1;
    return free || level.bridges.has(c) ? 0 : undefined;
  };
  if (cost(cell) === undefined) return line;
  if (canStep(level, color, line, cell)) return [...line, cell];
  const via = level.next.get(last(line))
    .filter((c) => cost(c) !== undefined && level.next.get(c).includes(cell) && canStep(level, color, line, c) &&
      !isConnected(level, color, [...line, c]) && canStep(level, color, [...line, c], cell))
    .sort((a, b) => cost(a) - cost(b))[0];
  return via === undefined ? line : [...line, via, cell];
}

/** The board with one colour's line replaced; lines it crosses keep the part before the crossing. */
function putLine(level, board, color, line) {
  const taken = new Set(line);
  const lines = new Map();
  for (const [c, old] of board.lines) {
    if (c === color) continue;
    const cut = old.findIndex((cell) => taken.has(cell) && !level.bridges.has(cell));
    const kept = cut < 0 ? old : old.slice(0, cut);
    if (kept.length > 1) lines.set(c, kept);
  }
  if (line.length > 1) lines.set(color, line);
  return { lines, owner: findOwners(level, lines, board.owner, color) };
}

/** Who holds which cell. A bridge belongs to the line that was there first; the other goes over it. */
function findOwners(level, lines, before, newest) {
  const owner = new Map();
  const onBridge = new Map();
  for (const color of [...lines.keys()].sort((a, b) => a - b)) {
    for (const cell of lines.get(color)) {
      if (level.bridges.has(cell)) onBridge.set(cell, [...(onBridge.get(cell) || []), color]);
      else owner.set(cell, color);
    }
  }
  for (const [cell, colors] of onBridge) {
    const old = before.get(cell);
    const first = colors.find((c) => c !== newest);
    owner.set(cell, colors.includes(old) ? old : first === undefined ? colors[0] : first);
  }
  return owner;
}

const sameLines = (a, b) => a.lines.size === b.lines.size &&
  [...a.lines].every(([color, line]) => String(line) === String(b.lines.get(color)));

/** Lines as base-4 numbers: per colour the start dot, the length, then the direction of every step. */
function packLines(level, lines) {
  const wide = [...level.next.values()].some((n) => n.length > 4);
  return squeeze(level.dots.flatMap((dots, color) => {
    const line = lines.get(color) || [];
    const steps = line.slice(1).map((cell, i) => level.next.get(line[i]).indexOf(cell));
    const length = [0, 2, 4, 6, 8, 10].map((shift) => line.length >> shift & 3);
    return [Math.max(0, dots.indexOf(line[0])), ...length, ...steps.flatMap((s) => (wide ? [s & 3, s >> 2] : [s]))];
  }));
}

function unpackLines(level, text) {
  const wide = [...level.next.values()].some((n) => n.length > 4);
  const numbers = expand(text);
  let at = 0;
  const read = () => numbers[at++] || 0;
  const lines = new Map();
  level.dots.forEach((dots, color) => {
    const line = [dots[read()]];
    const length = [0, 2, 4, 6, 8, 10].reduce((sum, shift) => sum + (read() << shift), 0);
    while (line.length < length) line.push(level.next.get(last(line))[wide ? read() + read() * 4 : read()]);
    if (length > 1) lines.set(color, line);
  });
  return { lines, owner: findOwners(level, lines, new Map(), -1) };
}

/* ---------- 4 Drawing ---------- */

const COLORS = ['e53935', '43a047', '1e88e5', 'fdd835', '00e5ff', 'ff8f00', 'ab47bc', '26a69a', '9e9d24', 'ec407a',
  '3949ab', '8d6e63', '546e7a', 'ffb300', 'c0ca33', '00acc1', '6d4c41', 'f4511e', '7cb342', '00897b', '8e24aa',
  '5e35b1', 'd81b60', '039be5'];
const paint = (color) => '#' + COLORS[color % COLORS.length];
const letter = (color) => String.fromCharCode(65 + color % 26) + (color < 26 ? '' : Math.floor(color / 26) + 1);
function label(color, { x, y }, size) {
  const [r, g, b] = paint(color).match(/\w\w/g).map((h) => parseInt(h, 16));
  return `<text x="${x}" y="${y}" font-size="${size}" fill="${0.299 * r + 0.587 * g + 0.114 * b > 153 ? '#000' : '#fff'}">${letter(color)}</text>`;
}

const svg = $('#board');
let view; // the board's corner and size in cells

/** The parts that never change while a level is played, and a group for the lines. */
function drawBoard(level) {
  const all = [...level.center.values()];
  const edge = level.hex ? 0.6 : 0.52;
  const [xs, ys] = [all.map((p) => p.x), all.map((p) => p.y)];
  view = { x: Math.min(...xs) - edge, y: Math.min(...ys) - edge };
  view.w = Math.max(...xs) + edge - view.x;
  view.h = Math.max(...ys) + edge - view.y;
  svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
  const outline = level.hex
    ? 'm0-.52l.45.26v.52l-.45.26l-.45-.26v-.52z'
    : 'm-.5-.5h1v1h-1z';
  svg.innerHTML = `<path class="cell" d="${all.map((p) => `M${p.x} ${p.y}${outline}`).join('')}"/>` +
    level.portals.map((c) => [['portal', 0.44], ['portal inner', 0.27]].map(([look, r]) => `<circle class="${look}" cx="${level.center.get(c).x}" cy="${level.center.get(c).y}" r="${r}"/>`).join('')).join('') +
    '<g id="lines"></g>' +
    level.dots.map((dots, color) => dots.map((c) => {
      const p = level.center.get(c);
      return `<circle cx="${p.x}" cy="${p.y}" r=".35" fill="${paint(color)}"/>` + (lettersOn(level) ? label(color, p, 0.45) : '');
    }).join('')).join('');
}
const lettersOn = (level) => getState().letters === '1' || level.dots.length > COLORS.length;

function drawLines(level, board) {
  const letters = lettersOn(level);
  const above = [];
  const paths = [...board.lines].map(([color, line]) => {
    if (letters) line.forEach((c, i) => { if (i % 2 && i < line.length - 1) above.push(label(color, level.center.get(c), 0.32)); });
    for (const c of level.bridges) {
      const { x, y } = level.center.get(c);
      if (line.includes(c) && board.owner.get(c) !== color) above.push(`<ellipse class="hump" cx="${x}" cy="${y}" rx=".27" ry=".18" fill="${paint(color)}"/>`);
    }
    return `<path class="pipe" stroke="${paint(color)}" stroke-width="${level.hex ? 0.45 : 0.5}" d="${trace(level, line)}"/>`;
  });
  $('#lines').innerHTML = paths.join('') + above.join('');
}

/** Which side of its cell a line leaves through; a jump (portal, wrap) uses the nearest board edge. */
function side(level, from, to) {
  const [dr, dc] = [level.row(to) - level.row(from), level.col(to) - level.col(from)];
  if (Math.abs(dr) + Math.abs(dc) === 1) return { x: dc, y: dr };
  const [r, c] = [level.row(from), level.col(from)];
  return [[c, -1, 0], [level.cols - 1 - c, 1, 0], [r, 0, -1], [level.rows - 1 - r, 0, 1]]
    .sort((a, b) => a[0] - b[0]).map(([, x, y]) => ({ x, y }))[0];
}

/** An SVG path along the line, with round corners. */
function trace(level, line) {
  const at = line.map((c) => level.center.get(c));
  if (level.hex) return 'M' + at.map((p) => `${p.x} ${p.y}`).join('L');
  let path = `M${at[0].x} ${at[0].y}`;
  at.forEach((p, i) => {
    const back = i > 0 && side(level, line[i], line[i - 1]);
    const on = i < at.length - 1 && side(level, line[i], line[i + 1]);
    if (back) path += `${Math.abs(p.x - at[i - 1].x) + Math.abs(p.y - at[i - 1].y) === 1 ? 'L' : 'M'}${p.x + back.x / 2} ${p.y + back.y / 2}`;
    if (!on) path += `L${p.x} ${p.y}`;
    else {
      const turn = back ? back.y * on.x - back.x * on.y : 0;
      if (back && back.x === on.x && back.y === on.y) path += `L${p.x} ${p.y}`;
      path += `${turn ? `A.5 .5 0 0 ${turn > 0 ? 1 : 0} ` : 'L'}${p.x + on.x / 2} ${p.y + on.y / 2}`;
    }
  });
  return path;
}

/* ---------- 5 Game ---------- */

let game = null; // { key, pack, index, level, board, history, moves, stroke, won }

function refresh() {
  const { level, board, moves, won } = game;
  drawLines(level, board);
  const joined = level.dots.filter((_, color) => isConnected(level, color, board.lines.get(color) || [])).length;
  svg.setAttribute('aria-label', `${level.rows}×${level.cols}, ${joined}/${level.dots.length}, ${board.owner.size}/${level.cells.length}`);
  const allJoined = joined === level.dots.length;
  const allFilled = board.owner.size === level.cells.length;
  $('#game').classList.toggle('won', won);
  $('#game').classList.toggle('full', allJoined && !allFilled && !game.stroke);
  $('#undo').disabled = !game.history.length;
  $('#restart').disabled = !moves;
  show({ moves });
  return allJoined && allFilled;
}

function setBoard(board, moves) {
  game.board = board;
  game.moves = moves;
  if (refresh() && !game.won) win();
  saveBoard(game.key, moves, game.won || !moves ? '' : packLines(game.level, board.lines));
}

/** The pointer's position in cells. */
function point(event) {
  const box = svg.getBoundingClientRect();
  const scale = Math.min(box.width / view.w, box.height / view.h);
  return {
    x: view.x + view.w / 2 + (event.clientX - box.left - box.width / 2) / scale,
    y: view.y + view.h / 2 + (event.clientY - box.top - box.height / 2) / scale,
  };
}

/** The cell under a point, or the nearest one: a finger outside the board still leads the line. */
function nearest({ x, y }, limit = Infinity) {
  let best;
  let bestScore = [limit, Infinity];
  for (const [cell, p] of game.level.center) {
    const [dx, dy] = [Math.abs(x - p.x), Math.abs(y - p.y)];
    const center = dx * dx + dy * dy;
    const outside = game.level.hex ? center : Math.max(dx - 0.5, 0) ** 2 + Math.max(dy - 0.5, 0) ** 2;
    if (outside < bestScore[0] || (outside === bestScore[0] && center < bestScore[1])) {
      best = cell;
      bestScore = [outside, center];
    }
  }
  return best;
}

function startStroke(event) {
  if (!game || game.won) return;
  // A second finger means zooming, not drawing.
  if (game.stroke) return dropStroke();
  if (!event.isPrimary || event.button) return;
  event.preventDefault();
  const from = point(event);
  const cell = nearest(from, game.level.hex ? 0.38 : 0.0001);
  if (cell === undefined) return;
  const { level, board } = game;
  const color = level.dotColor.has(cell) ? level.dotColor.get(cell) : board.owner.get(cell);
  if (color === undefined) return;
  // A dot starts its colour afresh, a line is picked up where it is touched.
  const line = level.dotColor.has(cell) ? [cell] : board.lines.get(color).slice(0, board.lines.get(color).indexOf(cell) + 1);
  game.stroke = { id: event.pointerId, from, color, line, before: board, moved: false, cutting: getState().cut === '1' };
  svg.setPointerCapture(event.pointerId);
}

function moveStroke(event) {
  const stroke = game && game.stroke;
  if (!stroke || event.pointerId !== stroke.id) return;
  const [a, b] = [stroke.from, point(event)];
  stroke.from = b;
  // Look at the way in between too, so that a fast swipe skips no cell.
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 4));
  let changed = false;
  let seen = nearest(a);
  for (let i = 1; i <= steps; i++) {
    const cell = nearest({ x: a.x + (b.x - a.x) * i / steps, y: a.y + (b.y - a.y) * i / steps });
    if (cell === seen) continue;
    seen = cell;
    if (!stroke.moved && cell === last(stroke.line)) continue;
    const line = extendLine(game.level, stroke.before.owner, stroke.color, stroke.line, cell, stroke.cutting);
    changed = changed || line !== stroke.line || !stroke.moved;
    stroke.moved = true;
    stroke.line = line;
  }
  if (!changed) return;
  game.board = putLine(game.level, stroke.before, stroke.color, stroke.line);
  refresh();
}

function endStroke(event) {
  const stroke = game && game.stroke;
  if (!stroke || event.pointerId !== stroke.id) return;
  game.stroke = null;
  if (!stroke.moved) return;
  // Only a changed board is a move; drawing the same line again is not.
  if (sameLines(game.board, stroke.before)) return dropTo(stroke.before);
  if (stroke.line.length > 1) count('pipes');
  if (isConnected(game.level, stroke.color, stroke.line)) setState({ connected: 1 });
  game.history.push(stroke.before);
  setBoard(game.board, game.moves + 1);
  checkAwards();
}

function dropStroke() {
  const before = game.stroke.before;
  game.stroke = null;
  dropTo(before);
}
function dropTo(board) {
  game.board = board;
  refresh();
}

svg.addEventListener('pointerdown', startStroke);
svg.addEventListener('pointermove', moveStroke);
svg.addEventListener('pointerup', endStroke);
svg.addEventListener('pointercancel', () => { if (game && game.stroke) dropStroke(); });
svg.addEventListener('contextmenu', (event) => event.preventDefault());
$('#undo').addEventListener('click', () => setBoard(game.history.pop(), game.moves - 1));
$('#restart').addEventListener('click', () => { $('#ask').returnValue = ''; $('#ask').showModal(); });
$('#ask').addEventListener('close', () => {
  if ($('#ask').returnValue !== 'yes') return;
  game.history = [];
  setBoard(EMPTY, 0);
});
$('#again').addEventListener('click', openPage);

function win() {
  const { pack, index, level, moves } = game;
  const result = Math.min(3, Math.max(1, moves - level.dots.length + 1));
  const state = getState();
  game.won = true;
  $('#game').classList.add('won', 'done');
  if (result === 1) setState({ perfect: 1 });
  if (pack === 'random') {
    count('random');
    count(index);
    setState({ now: '' });
  } else if (pack === 'daily') {
    const results = expand(state.day === String(game.day) ? state.results || '' : '');
    results[index] = better(results[index], result);
    setState({ daily: 1, day: game.day, results: squeeze(results) });
    if ([0, 1, 2, 3, 4].every((i) => results[i]) && +state.lastday !== game.day) {
      const streak = +state.lastday === game.day - 1 ? +state.streak + 1 : 1;
      setState({ lastday: game.day, streak, beststreak: Math.max(streak, +(state.beststreak || 0)) });
    }
  } else {
    saveDone(pack, index, result);
  }
  showBest(result);
}

function showBest(result) {
  const par = game.level.dots.length;
  show({ par, best: result ? (result === 3 ? '≥ ' : '') + (par + result - 1) : '–' });
}

/** Everything the achievements look at. */
function stats() {
  const state = getState();
  const done = getDone();
  const solved = (levels = []) => levels.filter(Boolean).length;
  return { ...state, levels: Object.values(done).reduce((sum, l) => sum + solved(l), 0), five: solved(done['5x5']) };
}

/** Marks what has been reached and announces what is new. Reached ones are kept, as positions in the list. */
function checkAwards() {
  const now = stats();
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

/* ---------- 6 Pages ----------
 * #                 packs            #5x5       levels of a pack   #5x5/12       a level
 * #daily            today's five     #daily/1   one of them
 * #random           difficulties     #random/easy
 * #settings, #awards
 */
async function openPage() {
  if (game && game.stroke) dropStroke();
  game = null;
  const [page, part] = location.hash.slice(1).split('/');
  const known = PACKS[page] || ['daily', 'random', 'settings', 'awards'].includes(page);
  let name = page;
  if (!known) name = 'home';
  else if (part) name = 'game';
  else if (PACKS[page] || page === 'daily') name = 'levels';
  try {
    if (name === 'home') showHome();
    if (name === 'levels') showLevels(page);
    if (name === 'game' && !(await showGame(page, part))) return;
    if (name === 'random') show(Object.assign({ random: 0 }, getState()));
    if (name === 'settings') showSettings();
    if (name === 'awards') checkAwards();
  } catch (error) {
    toast($('#msg-load').innerHTML);
    if (location.hash) location.hash = part && PACKS[page] ? page : '';
    throw error;
  }
  $$('main > section').forEach((section) => { section.hidden = section.id !== name; });
  document.body.classList.toggle('playing', name === 'game');
  $('#back').hidden = name === 'home';
  $('#back').href = part ? `#${page}` : '#';
  const title = PACKS[page] ? PACKS[page].link : $(`.cards a[href="#${page}"]`);
  $('#where').innerHTML = name === 'home' || !title ? 'Pipes' : title.querySelector('b').innerHTML;
  if (name !== 'game') scrollTo(0, 0);
}

const dailyResults = () => expand(getState().day === String(today()) ? getState().results || '' : '');

function showHome() {
  const state = getState();
  const done = getDone();
  for (const [name, pack] of Object.entries(PACKS)) {
    const solved = (done[name] || []).filter(Boolean).length;
    pack.link.querySelector('i').textContent = `${solved}/${pack.size}`;
    pack.link.querySelector('progress').value = solved;
  }
  show({
    dailyDone: dailyResults().filter(Boolean).length,
    streak: +state.lastday >= today() - 1 ? state.streak : 0,
    random: state.random || 0,
  });
}

const boardKey = (page, index) => (page === 'daily' ? `daily${today()}-${index}` : `${page}-${index}`);

function showLevels(page) {
  const results = page === 'daily' ? dailyResults() : getDone()[page] || [];
  const begun = getBoards().map((entry) => entry[0]);
  $('#grid').innerHTML = Array.from({ length: page === 'daily' ? 5 : PACKS[page].size }, (_, i) =>
    `<a href="#${page}/${i + 1}" class="s${results[i] || 0}${begun.includes(boardKey(page, i)) ? ' begun' : ''}">${i + 1}</a>`).join('');
}

/** The random level in progress for this difficulty, or a new one. */
function pickRandom(tier) {
  const [nowTier, pack, index] = (getState().now || '').split(' ');
  if (nowTier === tier) return [pack, +index];
  const { min, max } = $(`#random a[href="#random/${tier}"]`).dataset;
  const any = (list) => list[Math.floor(Math.random() * list.length)];
  const name = any(Object.keys(PACKS).filter((p) => PACKS[p].rows >= +min && PACKS[p].rows <= +max));
  const level = Math.floor(Math.random() * PACKS[name].size);
  setState({ now: `${tier} ${name} ${level}` });
  saveBoard('random', 0, '');
  return [name, level];
}

/** Loads and shows a level. False if the player has gone elsewhere in the meantime. */
async function showGame(page, part) {
  const hash = location.hash;
  const day = today();
  const random = page === 'random';
  const index = random ? part : part - 1;
  const size = page === 'daily' ? 5 : random ? 1 : PACKS[page].size;
  let level;
  if (random) level = await loadLevel(...pickRandom(part));
  else if (page === 'daily') level = (await dailyLevels(day))[index];
  else level = await loadLevel(page, index);
  if (hash !== location.hash) return false;

  const key = random ? 'random' : boardKey(page, index);
  const result = random ? 0 : (page === 'daily' ? dailyResults() : getDone()[page] || [])[index];
  game = { key, pack: page, index, day, level, board: EMPTY, history: [], moves: 0, stroke: null, won: false };
  const saved = getBoards().find((entry) => entry[0] === key);
  if (saved) {
    game.moves = +saved[1];
    game.board = unpackLines(level, saved[2]);
  }

  const goTo = (link, number) => (number > 0 && number <= size ? link.setAttribute('href', `#${page}/${number}`) : link.removeAttribute('href'));
  goTo($('#prev'), index);
  goTo($('#next'), index + 2);
  goTo($('#onward'), index + 2);
  $('#picker').hidden = random;
  $('#onward').hidden = random || index + 2 > size;
  $('#again').hidden = !random;
  $('#list').hidden = !random && index + 2 <= size;
  $('#list').href = random ? '#random' : `#${page === 'daily' ? '' : page}`;
  $('#game').classList.toggle('done', Boolean(result));
  show({ level: index + 1 });
  showBest(result);
  drawBoard(level);
  refresh();
  return true;
}

/* Settings and the backup code */
const backup = () => btoa(['pipes1', ...NAMES.map(readCookie)].join('|'));

function showSettings() {
  const state = getState();
  const form = $('#options').elements;
  form.lang.value = document.documentElement.lang;
  form.cut.checked = state.cut === '1';
  form.letters.checked = state.letters === '1';
  $('#code').value = backup();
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
  if (parts[0] !== 'pipes1' || parts.length !== 4 || /[;\s]/.test(parts.join(''))) return toast($('#msg-badcode').innerHTML);
  NAMES.forEach((name, i) => writeCookie(name, parts[i + 1]));
  event.target.reset();
  setLanguage();
  showSettings();
  toast($('#msg-restored').innerHTML);
});

const setLanguage = () => {
  document.documentElement.lang = getState().lang || (navigator.language.startsWith('de') ? 'de' : 'en');
};

// Writing the cookies again on every visit starts their lifetime anew.
NAMES.forEach((name) => writeCookie(name, readCookie(name)));
$('#nocookie').hidden = document.cookie.includes('pipes_state=');
setLanguage();
addEventListener('hashchange', openPage);
// Back after midnight: today's puzzles are different ones now.
document.addEventListener('visibilitychange', () => {
  const page = location.hash.split('/')[0];
  if (!document.hidden && ((game && game.pack === 'daily' && game.day !== today()) || page === '' || page === '#daily' && !game)) openPage();
});
openPage();
