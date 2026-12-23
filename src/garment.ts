import { cellAt, hash } from './patterns';
import type { Design, Pattern } from './patterns';

export const W = 1000;
export const H = 743;

const body = 'M417 125 C388 130 339 144 309 166 C282 185 266 216 270 255 C273 312 278 353 283 393 C292 454 283 514 289 566 C290 581 288 608 294 628 C299 650 313 654 332 656 C424 666 571 667 665 657 C689 655 705 646 710 626 C715 593 711 550 713 523 C714 472 711 430 719 378 C725 327 730 285 731 249 C733 207 715 181 689 162 C661 143 614 131 583 125 C569 150 545 174 500 176 C455 174 434 154 417 125Z';
const hem = 'M288 585 Q343 598 409 598 C507 604 626 603 712 582 L713 617 Q708 646 687 652 C609 674 386 670 320 654 Q293 648 291 625Z';
const sleeve = 'M-60 11 C-67 -11 -47 -30 -18 -33 C20 -37 59 -12 72 23 C83 55 72 94 64 122 C56 162 56 194 51 228 C47 265 50 315 47 350 Q49 379 46 411 Q44 431 32 436 Q-10 445 -43 429 Q-54 422 -54 408 L-53 365 C-55 320 -55 276 -59 245 C-66 190 -57 165 -61 134 C-67 95 -77 38 -60 11Z';
const cuff = 'M-54 375 Q-18 394 47 378 L46 411 Q43 430 33 436 Q-4 444 -43 429 Q-55 423 -54 406Z';
const collar = 'M405 126 Q428 102 464 100 Q506 96 537 101 Q572 106 596 126 L584 146 Q564 183 516 190 Q456 199 424 159Z M436 123 Q464 111 495 112 Q529 108 565 123 Q547 153 505 159 Q466 160 442 136Z';
const boundary = new Path2D(body);
const sleevePath = new Path2D(sleeve);
const hemPath = new Path2D(hem);
const cuffPath = new Path2D(cuff);
const collarPath = new Path2D(collar);

const makeCanvas = (width: number, height: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
};

function tint(hex: string, light: number, alpha = 1) {
  const rgb = [1, 3, 5].map(i => {
    const color = parseInt(hex.slice(i, i + 2), 16);
    return Math.max(0, Math.min(255, Math.round(light < 0 ? color * (1 + light) : color + (255 - color) * light)));
  });
  return `rgba(${rgb.join(',')},${alpha})`;
}

function makeStitch(hex: string, variant: number) {
  const tile = makeCanvas(42, 44);
  const c = tile.getContext('2d')!;
  c.scale(42, 44);
  c.fillStyle = tint(hex, -.32 + variant * .027);
  c.fillRect(0, 0, 1, 1);
  c.lineCap = 'round';
  for (const sign of [-1, 1]) {
    const jitter = hash(120, variant, sign) * .064 - .032;
    const start = .5 + sign * .41 + jitter;
    for (const [shift, width, shade] of [[0, .34, -.49], [-.029, .265, -.08], [-.06, .16, .15], [-.078, .07, .27]] as const) {
      c.beginPath();
      c.moveTo(start + shift, -.09);
      c.bezierCurveTo(start + shift, .23, .5 + sign * .22 + shift, .62, .5 + sign * .034 + shift, .91);
      c.lineWidth = width;
      c.strokeStyle = tint(hex, shade + (variant - 2) * .037);
      c.stroke();
    }
  }
  for (let i = 0; i < 38; i++) {
    const x = hash(771, variant, i), y = hash(775, i, variant);
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + (x < .5 ? 1 : -1) * .047, y + .064);
    c.strokeStyle = tint(hex, i % 2 ? .4 : -.53, .24);
    c.lineWidth = .012;
    c.stroke();
  }
  return tile;
}

const cache = new Map<string, HTMLCanvasElement[]>();

function stitches(colors: string[]) {
  return colors.map(hex => {
    let sprites = cache.get(hex);
    if (!sprites) {
      sprites = Array.from({ length: 5 }, (_, i) => makeStitch(hex, i));
      if (cache.size >= 45) cache.delete(cache.keys().next().value!);
      cache.set(hex, sprites);
    }
    return sprites;
  });
}

function rib(c: CanvasRenderingContext2D, clip: Path2D, color: string, sprites: HTMLCanvasElement[], left: number, top: number, width: number, height: number, pitch: number) {
  c.save();
  c.clip(clip);
  c.fillStyle = tint(color, -.35);
  c.fillRect(left, top, width, height);
  for (let x = left; x <= left + width; x += pitch) {
    const bend = 2.7 * Math.sin(x / 47);
    for (let y = top; y <= top + height; y += 7.3) c.drawImage(sprites[(Math.round(x + y + 1000) % 4)]!, x + bend * ((y - top) / height), y, pitch * .96, 7.5);
    c.strokeStyle = tint(color, -.5, .56);
    c.lineWidth = 1.15;
    c.beginPath();
    c.moveTo(x, top);
    c.lineTo(x + bend, top + height);
    c.stroke();
  }
  const shade = c.createLinearGradient(0, top, 0, top + height);
  shade.addColorStop(0, '#24141668');
  shade.addColorStop(.34, '#fff3d717');
  shade.addColorStop(.81, '#fff3d70d');
  shade.addColorStop(1, '#25101987');
  c.fillStyle = shade;
  c.fillRect(left, top, width, height);
  c.restore();
  c.strokeStyle = tint(color, -.56, .78);
  c.lineWidth = 1.35;
  c.stroke(clip);
}

function light(c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, start: string, end: string) {
  c.save();
  c.translate(x, y);
  c.scale(rx, ry);
  const gradient = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  gradient.addColorStop(0, start);
  gradient.addColorStop(1, end);
  c.fillStyle = gradient;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}

function fabric(c: CanvasRenderingContext2D, design: Design, pattern: Pattern, maps: HTMLCanvasElement[][], arm: boolean) {
  const outline = arm ? sleevePath : boundary;
  const dx = 10.1 - design.density * .058;
  const dy = dx * .91;
  const xStart = arm ? -82 : 264, xEnd = arm ? 86 : 735;
  const yStart = arm ? -38 : 115, yEnd = arm ? 439 : 665;
  c.save();
  c.clip(outline);
  c.fillStyle = design.colors[0]!;
  c.fillRect(xStart, yStart, xEnd - xStart, yEnd - yStart);
  let row = 0;
  for (let y = yStart; y < yEnd; y += dy, row++) {
    let column = 0;
    const tension = Math.sin(row * .14) * .59;
    for (let x = xStart; x < xEnd; x += dx, column++) {
      const relief = Math.sin(x / (arm ? 28 : 57) + y / 153) * (arm ? 1.1 : 2);
      const chartX = arm ? column + 5 : column - 1;
      const chartY = arm ? row + 12 : row;
      const color = cellAt(pattern, chartX, chartY);
      const variant = Math.floor(hash(169, column, row) * 5);
      c.drawImage(maps[color]![variant]!, x + tension, y + relief, dx + .28, dy + .55);
    }
  }
  if (arm) {
    light(c, -64, 213, 38, 240, '#21101180', '#21101100');
    light(c, 68, 139, 34, 250, '#29151b78', '#29151b00');
    light(c, -12, 118, 43, 192, '#fff1cb52', '#fff1cb00');
    light(c, 24, 344, 28, 54, '#33151d65', '#33151d00');
  } else {
    light(c, 272, 380, 106, 304, '#210f17a3', '#210f1700');
    light(c, 730, 390, 105, 293, '#2b151c85', '#2b151c00');
    light(c, 459, 242, 154, 147, '#ffeac86d', '#ffeac800');
    light(c, 540, 476, 161, 133, '#ffe8c751', '#ffe8c700');
    light(c, 352, 471, 28, 152, '#32101857', '#32101800');
    light(c, 668, 494, 25, 153, '#32101849', '#32101800');
    light(c, 420, 584, 76, 33, '#42151a72', '#42151a00');
    light(c, 626, 570, 43, 37, '#42151a64', '#42151a00');
  }
  c.restore();
  c.strokeStyle = tint(design.colors[0]!, -.55, .91);
  c.lineWidth = 1.3;
  c.stroke(outline);
}

function neck(c: CanvasRenderingContext2D, color: string) {
  c.save();
  c.clip(collarPath, 'evenodd');
  c.fillStyle = tint(color, -.31);
  c.fillRect(399, 95, 205, 103);
  for (let i = 0; i < 65; i++) {
    const angle = Math.PI * i / 64;
    c.beginPath();
    c.moveTo(500 + Math.cos(angle) * 73, 123 + Math.sin(angle) * 40);
    c.quadraticCurveTo(500 + Math.cos(angle) * 78, 123 + Math.sin(angle) * 57, 500 + Math.cos(angle) * 99, 121 + Math.sin(angle) * 73);
    c.lineWidth = 3.9;
    c.strokeStyle = tint(color, -.55);
    c.stroke();
    c.lineWidth = 1.8;
    c.strokeStyle = tint(color, .17 + (i % 5) * .026);
    c.stroke();
  }
  c.lineWidth = .72;
  for (let y = 104; y < 128; y += 3) {
    c.strokeStyle = tint(color, y % 2 ? -.38 : .18, .8);
    c.beginPath();
    c.moveTo(403, y + 5);
    c.quadraticCurveTo(498, y - 16, 602, y + 5);
    c.stroke();
  }
  light(c, 512, 106, 90, 36, '#281014a4', '#28101400');
  c.restore();
  c.lineWidth = 1.3;
  c.strokeStyle = tint(color, -.49);
  c.stroke(collarPath);
}

function seam(c: CanvasRenderingContext2D, path: string, color: string) {
  const p = new Path2D(path);
  c.strokeStyle = tint(color, -.55, .74);
  c.lineWidth = 2.7;
  c.stroke(p);
  c.strokeStyle = tint(color, .35, .59);
  c.lineWidth = 1.2;
  c.setLineDash([1.5, 3.2]);
  c.stroke(p);
  c.setLineDash([]);
}

export function paintGarment(canvas: HTMLCanvasElement, design: Design, pattern: Pattern, scale = 1) {
  const w = Math.round(W * scale), h = Math.round(H * scale);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const c = canvas.getContext('2d')!;
  c.setTransform(w / W, 0, 0, h / H, 0, 0);
  c.clearRect(0, 0, W, H);
  const maps = stitches(design.colors);
  const main = design.colors[0]!;
  for (const right of [false, true]) {
    c.save();
    if (right) { c.translate(W, 0); c.scale(-1, 1); }
    c.translate(314, 179);
    c.rotate(.55);
    fabric(c, design, pattern, maps, true);
    rib(c, cuffPath, main, maps[0]!, -61, 374, 116, 72, 4.3);
    seam(c, 'M-54 376 Q-5 399 47 380', main);
    c.restore();
  }
  fabric(c, design, pattern, maps, false);
  rib(c, hemPath, main, maps[0]!, 285, 579, 432, 93, 4.7);
  seam(c, 'M290 588 Q499 612 710 585', main);
  seam(c, 'M309 170 Q277 208 278 271 L288 390 M690 167 Q728 203 723 272 L714 387', main);
  neck(c, main);
  return canvas;
}

export function garmentPreview(design: Design, pattern: Pattern, scale: number) {
  return paintGarment(makeCanvas(1, 1), design, pattern, scale);
}

function typography(c: CanvasRenderingContext2D, font: string, color: string, words: string, x: number, y: number) {
  c.font = font;
  c.fillStyle = color;
  c.fillText(words, x, y);
}

export function makePostcard(design: Design, pattern: Pattern, name: string) {
  const canvas = makeCanvas(1800, 1260);
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#f3ebdc';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.strokeStyle = '#a6987e';
  c.lineWidth = 2;
  c.strokeRect(35, 35, 1730, 1190);
  c.strokeRect(46, 46, 1708, 1168);
  c.textAlign = 'center';
  typography(c, '24px monospace', '#8e3b33', 'K N I T   H A P P E N S   /   W I N T E R   E D I T I O N', 900, 106);
  typography(c, 'italic 94px Georgia', '#25372d', 'Season’s stitches', 900, 224);
  c.shadowColor = '#2c1f1b50';
  c.shadowBlur = 34;
  c.shadowOffsetY = 26;
  c.drawImage(garmentPreview(design, pattern, 1.55), 203, 188, 1394, 1035.7);
  c.shadowColor = 'transparent';
  typography(c, '32px Georgia', '#25372d', name, 900, 1128);
  typography(c, '20px monospace', '#8e3b33', 'WINTER WORKSHOP    /    SEED ' + design.seed, 900, 1170);
  return canvas;
}

export function makeChart(design: Design, pattern: Pattern, name: string) {
  const { chartWidth: cols, chartHeight: rows } = pattern;
  const size = cols > 30 ? 18 : 34, pad = 88;
  const canvas = makeCanvas(Math.max(1000, cols * size + pad * 2), rows * size + 365);
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, canvas.width, canvas.height);
  typography(c, '20px monospace', '#82483a', 'K N I T   H A P P E N S   /   C H A R T', pad, 62);
  typography(c, '40px Georgia', '#25372d', name, pad, 118);
  typography(c, '19px sans-serif', '#45362d', 'Decorative colourwork repeat · ' + cols + ' stitches × ' + rows + ' rows', pad, 151);
  typography(c, '16px sans-serif', '#45362d', 'This chart covers colour placement only. Use separate garment construction instructions.', pad, 178);
  const chartTop = 216;
  c.textAlign = 'center';
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const ink = cellAt(pattern, x, y);
    const px = pad + x * size, py = chartTop + y * size;
    c.fillStyle = design.colors[ink]!;
    c.fillRect(px, py, size, size);
    c.lineWidth = .7;
    c.strokeStyle = '#342a306e';
    c.strokeRect(px, py, size, size);
    const hex = design.colors[ink]!;
    const luma = [1, 3, 5].reduce((sum, i, k) => sum + parseInt(hex.slice(i, i+2), 16) * [.299,.587,.114][k]!, 0);
    typography(c, (size < 20 ? '9' : '14') + 'px monospace', luma < 137 ? '#fff7ed' : '#2c2620', String(ink + 1), px + size / 2, py + size * .72);
  }
  c.textAlign = 'left';
  for (let i = 0, y = chartTop + rows * size + 38; i < 5; i++) {
    const x = pad + i * 152;
    c.fillStyle = design.colors[i]!;
    c.fillRect(x, y, 35, 30);
    typography(c, '16px monospace', '#292925', (i + 1) + '  ' + design.colors[i], x + 44, y + 20);
  }
  return canvas;
}
