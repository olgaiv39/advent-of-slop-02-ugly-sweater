export const modes = ['Nordic Geometry', 'Cellular Automata', 'Conway’s Game of Life', 'Fractal Christmas', 'Glitch Christmas', 'Design Your Own'] as const;
export type Mode = 0 | 1 | 2 | 3 | 4 | 5;
export const palettes = {
  'Nordic Christmas': ['#9e302d', '#f4e3ba', '#24453c', '#d2a653', '#611c2e'],
  'Mulled Wine': ['#6c253d', '#f0d7b1', '#ae6260', '#dcac59', '#2d263f'],
  'Midnight Snow': ['#23344e', '#e9e9dc', '#748c99', '#ca9a51', '#9c3d49'],
  'Forest Cabin': ['#385144', '#efdfb6', '#772e37', '#c39a52', '#232d2a'],
  'Gingerbread': ['#985d3e', '#f3e2be', '#68392e', '#be633f', '#3e5b4b'],
  'Retro 1980s': ['#503759', '#f7d8bd', '#2e8582', '#df834f', '#a94365'],
  'Corporate Christmas': ['#273948', '#cbd6d1', '#963b40', '#bf9850', '#447459'],
  'Questionable Taste': ['#b52f45', '#ebd796', '#4356a0', '#e1994c', '#729442'],
};
export type Palette = keyof typeof palettes;
export const rulePresets = [30, 54, 90, 110, 150];
export const lifeNames = ['Glider fleet', 'Pulsars', 'Blinkers', 'Seeded random'];
export const fractalNames = ['Sierpiński triangle', 'Pascal modulo 2', 'Koch snowflake', 'Branching fir'];
export const initialNames = ['Single stitch', 'Seeded random', 'Alternating', 'Three stitches'];

export interface Design {
  version: 1;
  mode: Mode;
  palette: Palette;
  colors: string[];
  locks: boolean[];
  seed: number;
  ugly: number;
  density: number;
  motif: number;
  symmetry: boolean;
  repeat: number;
  rule: number;
  initial: number;
  life: number;
  gen: number;
  fractal: number;
  depth: number;
  tileWidth: number;
  tileHeight: number;
  tile: number[];
}

export const TILE = 24;
export const LIFE_SIZE = 48;
export const CHART_W = 80;
export const CHART_H = 88;
const mod = (x: number, n: number) => ((x % n) + n) % n;

export function hash(seed: number, x: number, y: number) {
  let n = (seed ^ Math.imul(x + 11939, 0x9e3779b1) ^ Math.imul(y + 379, 0x85ebca77)) >>> 0;
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function nextSeed(seed: number) {
  return (Math.imul(seed, 1664525) + 1013904223) >>> 0;
}

const blank = () => Array<number>(TILE ** 2).fill(0);
const firstTile = () => {
  const tile = blank();
  for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
    const d = Math.abs(x - 5.5) + Math.abs(y - 5.5);
    tile[y * TILE + x] = d === 5 || d === 1 ? 1 : d === 7 ? 2 : 0;
  }
  return tile;
};

export function defaults(): Design {
  return { version: 1, mode: 0, palette: 'Nordic Christmas', colors: [...palettes['Nordic Christmas']], locks: Array<boolean>(5).fill(false), seed: 2412, ugly: 0, density: 62, motif: 60, symmetry: true, repeat: 2, rule: 90, initial: 0, life: 0, gen: 0, fractal: 0, depth: 4, tileWidth: 12, tileHeight: 12, tile: firstTile() };
}

export const presets: { name: string; settings: Partial<Design> }[] = [
  { name: 'Grandma’s Algorithm', settings: {} },
  { name: 'Christmas in Binary', settings: { mode: 1, palette: 'Midnight Snow', rule: 90, initial: 0, seed: 86, ugly: 14 } },
  { name: 'The Reindeer Incident', settings: { mode: 4, palette: 'Gingerbread', motif: 84, seed: 481, ugly: 45 } },
  { name: 'Rule 110', settings: { mode: 1, palette: 'Mulled Wine', rule: 110, initial: 1, seed: 110 } },
  { name: 'Recursive Christmas', settings: { mode: 3, palette: 'Forest Cabin', fractal: 2, depth: 4, seed: 192 } },
  { name: 'Corporate Holiday Compliance', settings: { mode: 0, palette: 'Corporate Christmas', motif: 42, seed: 180, repeat: 1, ugly: 21 } },
  { name: 'Life Finds a Way', settings: { mode: 2, palette: 'Midnight Snow', life: 1, gen: 4, seed: 73, ugly: 22 } },
  { name: 'Absolutely Unwearable', settings: { mode: 4, palette: 'Questionable Taste', motif: 100, ugly: 100, seed: 1986, symmetry: false, repeat: 3 } },
  { name: 'One Stitch at a Time', settings: { mode: 5, palette: 'Gingerbread' } },
];

export function preset(index: number): Design {
  const design = { ...defaults(), ...presets[index]?.settings };
  design.colors = [...palettes[design.palette]];
  return design;
}

const ranges = {
  mode: [0, 5], seed: [0, 4294967295], ugly: [0, 100], density: [35, 85], motif: [20, 100],
  repeat: [1, 4], rule: [0, 255], initial: [0, 3], life: [0, 3], gen: [0, 512], fractal: [0, 3],
  depth: [1, 7], tileWidth: [6, 24], tileHeight: [6, 24],
} as const;

export function validate(data: unknown): Design {
  if (!data || typeof data !== 'object') throw new Error('Choose a Knit Happens configuration.');
  const d = data as Record<string, unknown>;
  if (d.version !== 1) throw new Error('This configuration version is unsupported.');
  for (const [key, [min, max]] of Object.entries(ranges)) {
    const value = d[key];
    if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw new Error('Invalid setting: ' + key);
  }
  if (typeof d.palette !== 'string' || !Object.hasOwn(palettes, d.palette)) throw new Error('Unknown yarn palette.');
  if (typeof d.symmetry !== 'boolean') throw new Error('Invalid symmetry setting.');
  if (!Array.isArray(d.colors) || d.colors.length !== 5 || d.colors.some(color => typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color))) throw new Error('Five hex yarn colours are required.');
  if (!Array.isArray(d.locks) || d.locks.length !== 5 || d.locks.some(lock => typeof lock !== 'boolean')) throw new Error('Invalid yarn locks.');
  if (!Array.isArray(d.tile) || d.tile.length !== TILE ** 2 || d.tile.some(cell => !Number.isInteger(cell) || cell < 0 || cell > 4)) throw new Error('Invalid pattern tile.');
  const result = defaults();
  for (const key of Object.keys(result)) Object.assign(result, { [key]: d[key] });
  return result;
}

const compactKeys = ['mode','palette','colors','locks','seed','ugly','density','motif','symmetry','repeat','rule','initial','life','gen','fractal','depth','tileWidth','tileHeight'] as const;

export function shareCode(d: Design) {
  const tile = d.tile.map(String).join('');
  return btoa(JSON.stringify([1, ...compactKeys.map(k => d[k]), tile === firstTile().join('') ? '' : tile]))
    .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function readCode(code: string) {
  if (code.length > 3000 || !/^[\w-]+$/.test(code)) throw new Error('Invalid share link.');
  const values: unknown[] = JSON.parse(atob(code.replaceAll('-', '+').replaceAll('_', '/')));
  if (!Array.isArray(values) || values.length !== compactKeys.length + 2) throw new Error('Incomplete share link.');
  const tile = values.at(-1);
  if (typeof tile !== 'string' || (tile && !/^[0-4]{576}$/.test(tile))) throw new Error('Invalid share tile.');
  return validate({ version: values[0], ...Object.fromEntries(compactKeys.map((key, i) => [key, values[i + 1]])), tile: tile ? Array.from(tile, Number) : firstTile() });
}

export function elementary(rule: number, initial: number, seed: number, width: number, height: number) {
  const cells = new Uint8Array(width * height);
  for (let x = 0; x < width; x++) {
    const gap = Math.abs(x - Math.floor(width / 2));
    cells[x] = Number(initial === 0 ? gap === 0 : initial === 1 ? hash(seed, x, 0) < .44 : initial === 2 ? x % 2 === 0 : gap < 2);
  }
  for (let y = 1; y < height; y++) for (let x = 0; x < width; x++) {
    const row = (y - 1) * width;
    const mask = (cells[row + mod(x - 1, width)]! << 2) | (cells[row + x]! << 1) | cells[row + (x + 1) % width]!;
    cells[y * width + x] = (rule >>> mask) & 1;
  }
  return cells;
}

export function stepLife(cells: Uint8Array, size: number) {
  const next = new Uint8Array(cells.length);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let count = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      if (i || j) count += cells[mod(y + j, size) * size + mod(x + i, size)]!;
    }
    const at = y * size + x;
    next[at] = Number(count === 3 || (count === 2 && cells[at] === 1));
  }
  return next;
}

function lifeStart(pattern: number, seed: number) {
  const board = new Uint8Array(LIFE_SIZE ** 2);
  const mark = (x: number, y: number) => { board[mod(y, LIFE_SIZE) * LIFE_SIZE + mod(x, LIFE_SIZE)] = 1; };
  if (pattern === 3) {
    for (let y = 0; y < LIFE_SIZE; y++) for (let x = 0; x < LIFE_SIZE; x++) if (hash(seed, x, y) < .31) mark(x, y);
  } else if (pattern === 0) {
    for (let i = 0; i < 12; i++) {
      const x = 2 + i % 4 * 12;
      const y = 3 + Math.floor(i / 4) * 15 + i % 3;
      for (const [dx, dy] of [[1,0],[2,1],[0,2],[1,2],[2,2]] as const) mark(x + dx, y + dy);
    }
  } else if (pattern === 1) {
    for (const x of [12, 36]) for (const y of [12, 36]) {
      for (const axis of [-6,-1,1,6]) for (const arm of [-4,-3,-2,2,3,4]) {
        mark(x + axis, y + arm);
        mark(x + arm, y + axis);
      }
    }
  } else {
    for (let y = 4; y < LIFE_SIZE; y += 8) for (let x = 4; x < LIFE_SIZE; x += 8) {
      for (let d = -1; d <= 1; d++) mark(x + d, y);
    }
  }
  return board;
}

let lifeCache: { key: string; gen: number; board: Uint8Array } | undefined;

export function lifeBoard(d: Design) {
  const key = d.life + '/' + d.seed;
  if (!lifeCache || lifeCache.key !== key || lifeCache.gen > d.gen) lifeCache = { key, gen: 0, board: lifeStart(d.life, d.seed) };
  while (lifeCache.gen < d.gen) {
    lifeCache.board = stepLife(lifeCache.board, LIFE_SIZE);
    lifeCache.gen++;
  }
  return lifeCache.board;
}

const motifs: Record<string, string[]> = {
  flake: [
    '.....#.....','.#...#...#.','..#..#..#..','...#.#.#...','....###....','###########',
    '....###....','...#.#.#...','..#..#..#..','.#...#...#.','.....#.....',
  ],
  star: [
    '.....#.....','.....#.....','..#..#..#..','...#.#.#...','....###....','###########',
    '....###....','...#.#.#...','..#..#..#..','.....#.....','.....#.....',
  ],
  deer: [
    '........#.#...','.......##.#...','........##....','........##.#..','.......#####..',
    '.......###....','..#.#####.....','...######.....','...######.....','....#..#......','...##...##....',
  ],
  fir: ['....#....','...###...','..#####..','...###...','..#####..','.#######.','..#####..','.#######.','#########','....#....','....#....'],
  diamond: ['...#...','..#.#..','.#...#.','#..#..#','.#...#.','..#.#..','...#...'],
  gift: ['..#.#..','...#...','#######','#..#..#','#######','#..#..#','#######'],
  candy: ['..###..','.#...#.','.#...#.','...##..','..##...','..##...','..##...','..##...'],
};

function ornament(name: string, x: number, y: number, pitch: number, mirror: boolean) {
  const row = motifs[name]![y];
  if (!row) return false;
  const tile = Math.floor(x / pitch);
  let u = mod(x, pitch) - Math.floor((pitch - row.length) / 2);
  if (mirror && mod(tile, 2)) u = row.length - 1 - u;
  return row[u] === '#';
}

function nordic(d: Design, x: number, y: number, glitch = false) {
  const repeated = [66, 54, 43, 35][d.repeat - 1]!;
  const row = mod(y + 5, repeated);
  const pitch = Math.max(14, 23 - Math.floor(d.motif / 12));
  const shifted = x + (d.symmetry ? 1 : Math.floor(row / 3));
  if (row === 0 || row === 14 || row === 30 || row === 42) return (x + row) % 4 === 0 ? 3 : 1;
  if (row === 2 || row === 12 || row === 16 || row === 28 || row === 32 || row === 40) return (shifted + row) % 4 < 2 ? 2 : 0;
  if (row >= 3 && row <= 13 && ornament('flake', shifted, row - 3, pitch, false)) return 1;
  if (row >= 17 && row <= 27 && ornament('deer', shifted + 3, row - 17, pitch + 4, d.symmetry)) return glitch ? 3 : 1;
  if (row >= 33 && row <= 39) return ornament('diamond', shifted, row - 33, 9 + Math.round((100 - d.motif) / 30), false) ? 3 : 2;
  if (row >= 44 && row < 55 && ornament(glitch ? 'star' : 'fir', shifted, row - 44, pitch, d.symmetry)) return 1;
  return 0;
}

type Point = [number, number];
const mix = ([x, y]: Point, [u, v]: Point, q: number): Point => [x + (u - x) * q, y + (v - y) * q];
function pixelLine(board: Uint8Array, a: Point, b: Point, ink: number) {
  const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2));
  for (let i = 0; i <= steps; i++) {
    const [x, y] = mix(a, b, i / steps).map(Math.round) as Point;
    if (x >= 0 && x < 64 && y >= 0 && y < 64) board[y * 64 + x] = ink;
  }
}

function fractalBoard(d: Design) {
  const board = new Uint8Array(64 ** 2);
  if (d.fractal === 0 || d.fractal === 1) {
    const size = 2 ** Math.min(d.depth, 6);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      const v = Math.floor(y / 64 * size);
      const u = d.fractal === 0
        ? Math.floor((x - (64 - (v + 1) * 64 / size) / 2) / 64 * size)
        : Math.floor(x / 64 * size);
      if (u >= 0 && u <= v && (u & (v - u)) === 0) board[y * 64 + x] = 1 + (v === size - 1 ? 2 : 0);
    }
  } else if (d.fractal === 2) {
    function edge(a: Point, b: Point, depth: number) {
      if (depth === 0) { pixelLine(board, a, b, 1); return; }
      const c = mix(a, b, 1 / 3);
      const e = mix(a, b, 2 / 3);
      const dx = e[0] - c[0], dy = e[1] - c[1];
      const peak: Point = [c[0] + dx * .5 + dy * Math.sqrt(3) / 2, c[1] + dy * .5 - dx * Math.sqrt(3) / 2];
      edge(a, c, depth - 1); edge(c, peak, depth - 1); edge(peak, e, depth - 1); edge(e, b, depth - 1);
    }
    const points: Point[] = [[31.5, 6], [54, 45], [9, 45]];
    for (let i = 0; i < 3; i++) edge(points[i]!, points[(i + 1) % 3]!, d.depth);
  } else {
    function branch(origin: Point, length: number, angle: number, depth: number) {
      const end: Point = [origin[0] + Math.sin(angle) * length, origin[1] - Math.cos(angle) * length];
      pixelLine(board, origin, end, depth % 3 === 0 ? 3 : 1);
      if (depth > 1) {
        branch(end, length * .73, angle - .49, depth - 1);
        branch(end, length * .73, angle + .49, depth - 1);
      }
    }
    branch([31.5, 61], 16, 0, d.depth);
  }
  return board;
}

export interface Pattern {
  cells: Uint8Array;
  width: number;
  height: number;
  chartWidth: number;
  chartHeight: number;
  score: number;
  metrics: [number, number, number];
}

export function generate(d: Design): Pattern {
  const life = d.mode === 2 ? lifeBoard(d) : null;
  const auto = d.mode === 1 ? elementary(d.rule, d.initial, d.seed, CHART_W, CHART_H) : null;
  const fractal = d.mode === 3 ? fractalBoard(d) : null;
  const cells = new Uint8Array(CHART_W * CHART_H);
  const used = new Set<number>();
  let decorated = 0, collisions = 0, edges = 0;
  const ugly = d.ugly / 100;
  for (let y = 0; y < CHART_H; y++) for (let x = 0; x < CHART_W; x++) {
    const at = y * CHART_W + x;
    const bandNoise = hash(d.seed, 0, Math.floor(y / 3));
    const noise = hash(d.seed, x, y);
    const shift = Math.round((hash(d.seed, 1, Math.floor(y / 2)) - .5) * (d.mode === 4 ? 18 : 12 * ugly));
    let ink = 0;
    switch (d.mode) {
      case 0:
      case 4:
        ink = nordic(d, x + shift, y, d.mode === 4);
        if (d.mode === 4 && bandNoise < .31 && ink) ink = 1 + Math.floor(hash(d.seed, Math.floor(x / 5), y) * 4);
        if (d.mode === 4 && ornament('deer', x + Math.floor(y / 8) * 4, mod(y + 8, 26) - 12, 34, false)) ink = ink ? 4 : 3;
        break;
      case 1:
        ink = auto![at] ? (y % 18 <= 1 ? 3 : 1) : (y % 22 === 0 ? 2 : 0);
        break;
      case 2: {
        const u = mod(Math.floor(x / 2), LIFE_SIZE), v = mod(Math.floor(y / 2), LIFE_SIZE);
        if (life![v * LIFE_SIZE + u]) ink = 1;
        else if (life![mod(v - 1, LIFE_SIZE) * LIFE_SIZE + u] || life![v * LIFE_SIZE + mod(u - 1, LIFE_SIZE)]) ink = 2;
        break;
      }
      case 3: {
        const u = mod(x - 8, 64), v = mod(y - 2, 64);
        ink = fractal![v * 64 + u]! || (y % 24 === 0 ? 2 : 0);
        break;
      }
      case 5:
        ink = d.tile[mod(y, d.tileHeight) * TILE + mod(x, d.tileWidth)]!;
        break;
    }
    if (ugly > 0) {
      const fill = hash(d.seed, Math.floor(x / 3), Math.floor(y / 3));
      const extra = ['gift', 'candy', 'fir', 'star', 'deer'][Math.floor(bandNoise * 5)]!;
      const ghost = ornament(extra, x + shift + Math.floor(y / 8), mod(y + 8, 19) - 3, 17, false);
      if ((ghost && fill < ugly ** 1.26) || (noise < ugly ** 2 * .135)) {
        if (ink) collisions++;
        ink = 1 + Math.floor(hash(d.seed ^ 2069, x, y) * 4);
      } else if (ink && fill < ugly * .52) ink = 1 + Math.floor(bandNoise * 4);
      if (!ink && ugly > .64 && hash(d.seed, Math.floor(x / 8), Math.floor(y / 5)) < (ugly - .64) * 1.3) ink = 4;
    }
    cells[at] = ink;
    used.add(ink);
    if (ink) decorated++;
    if (x > 0 && cells[at - 1] !== ink) edges++;
  }
  const cover = decorated / cells.length;
  const interference = collisions / cells.length;
  const contrast = edges / cells.length;
  const yarns = d.colors.map(hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)));
  let colorClash = 0;
  const usedColors = [...used].sort((a, b) => a - b);
  usedColors.forEach((a, i) => usedColors.slice(i + 1).forEach(b => {
    const chroma = (rgb: number[]) => Math.max(...rgb) - Math.min(...rgb);
    if (chroma(yarns[a]!) > 55 && chroma(yarns[b]!) > 55) colorClash++;
  }));
  const score = Math.min(100, Math.round(cover * 46 + contrast * 69 + interference * 185 + colorClash * 1.9));
  const chartWidth = d.mode === 5 && !d.ugly ? d.tileWidth : CHART_W;
  const chartHeight = d.mode === 5 && !d.ugly ? d.tileHeight : CHART_H;
  return { cells, width: CHART_W, height: CHART_H, chartWidth, chartHeight, score, metrics: [Math.round(cover * 100), Math.round(interference * 100), colorClash] };
}

export function cellAt(p: Pattern, x: number, y: number) {
  return p.cells[mod(y, p.height) * p.width + mod(x, p.width)]!;
}

export const explanations = [
  'Rows alternate geometric borders with pixel motifs. Density changes the spacing between motifs, repetition changes the row cycle, and symmetry mirrors alternate reindeer.',
  'Each stitch reads three neighbours from the previous row. Their binary value, from 000 to 111, selects that bit of the rule number. The outer columns wrap.',
  'An occupied cell survives with two or three live neighbours. An empty cell becomes occupied with exactly three. All eight neighbours are counted and the edges wrap.',
  'Sierpiński and Pascal use the parity of binomial coefficients. The Koch curve replaces each edge with four one-third segments. The fir recursively grows two mirrored branches.',
  'The seed fixes each displaced band, colour substitution and stray reindeer. The ugliness dial adds motif collisions and yarn substitutions without changing the underlying generator.',
  'The rectangular tile repeats in both directions. Each pixel becomes one knit stitch. Mirror painting reflects a stroke across the corresponding tile axis.',
];
