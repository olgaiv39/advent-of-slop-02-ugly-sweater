import './style.css';
import {
  cellAt, defaults, elementary, explanations, fractalNames, generate, hash, initialNames, lifeNames, lifeSource, lifeStart, modes,
  nextSeed, palettes, preset, presets, readCode, rulePresets, shareCode, TILE, validate,
} from './patterns';
import type { Design, Mode, Palette, Pattern } from './patterns';
import { garmentPreview, H, makeChart, makePostcard, paintGarment, W } from './garment';

import { MAX_GENERATION } from './life.ts';
import { LifeReplay } from './life-scheduler.ts';
import { DraftStore, STORAGE_KEY } from './storage.ts';
import { latestRequest, PointerStroke } from './interactions.ts';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = el<HTMLCanvasElement>('sweater');
const modeSelect = el<HTMLSelectElement>('mode');
const presetSelect = el<HTMLSelectElement>('preset');
const paletteSelect = el<HTMLSelectElement>('palette');
const optionPanel = el('mode-options');
const stage = el('stage');
const wrap = el('garment-wrap');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const draft = new DraftStore({
  read: () => localStorage.getItem(STORAGE_KEY),
  write: value => localStorage.setItem(STORAGE_KEY, value),
});
const replay = new LifeReplay();
const imports = latestRequest();
const levelNames = ['Respectable', 'Family Dinner', 'Office Christmas Party', 'A Questionable Decision', 'HR Incident'];
let startingNote = '';
let design = restore();
type Preview = { design: Design; label: string; key: string; pattern: Pattern };
let rendered: (Preview & { scale: number }) | undefined;
let completed: Preview | undefined;
let renderRevision = 0;
let renderDirty = true;
let closeStroke: (() => void) | undefined;
let retainedLocal: Design | undefined;
let renderFrame = 0;
let savedTimer = 0;
let lifeTimer = 0;
const startingCode = shareCode(design);
let currentPreset = presets.findIndex((_, i) => shareCode(preset(i)) === startingCode);
let brush = 1;
let tool: 'paint' | 'erase' | 'fill' = 'paint';
let mirrorX = false, mirrorY = false;
let undoStack: number[][] = [], redoStack: number[][] = [];
let editorCursor = { x: 0, y: 0 };
let notifyTimer = 0;

function restore() {
  const local = draft.load();
  if (location.hash.startsWith('#d=')) {
    try {
      const shared = readCode(location.hash.slice(3));
      draft.openPreview('shared');
      return shared;
    } catch { startingNote = 'This design link could not be opened.'; }
  }
  return local;
}

function notice(message: string) {
  const box = el('notice');
  box.textContent = message;
  box.hidden = false;
  window.clearTimeout(notifyTimer);
  notifyTimer = window.setTimeout(() => { box.hidden = true; }, 5400);
}

function draftStatus() {
  const messages = {
    local: '',
    shared: 'This shared design is separate from your local draft.',
    imported: 'This imported design is separate from your local draft.',
    protected: 'The existing local draft is protected. You can save this design separately as JSON.',
    conflict: 'The local draft changed in another tab. This design is still open here.',
    unavailable: 'Local storage is unavailable. This design is still open here.',
    failed: 'The local draft could not be saved. You can retry or export JSON.',
    'replacement-failed': 'The local draft could not be replaced. You can retry or export JSON.',
  };
  const confirmation = draft.confirming;
  const panel = el('draft-status');
  panel.hidden = draft.status === 'local';
  el('draft-message').textContent = confirmation
    ? 'Replace the existing local draft with this design?'
    : messages[draft.status];
  el('draft-save').textContent = confirmation ? 'Replace local draft'
    : draft.status === 'failed' ? 'Retry saving' : 'Save as local draft';
  el('draft-cancel').hidden = !confirmation;
}

function writeDesign() {
  window.clearTimeout(savedTimer);
  savedTimer = 0;
  draft.flush();
  draftStatus();
}

function persist() {
  if (location.hash.startsWith('#d=')) history.replaceState(null, '', location.pathname + location.search);
  draft.stage(design);
  draftStatus();
  window.clearTimeout(savedTimer);
  savedTimer = window.setTimeout(writeDesign, 100);
}

el('draft-save').addEventListener('click', () => {
  draft.saveExplicitly(design);
  if (draft.status === 'local') {
    retainedLocal = undefined;
    notice('Local draft saved.');
  }
  draftStatus();
});
el('draft-cancel').addEventListener('click', () => {
  draft.cancelReplacement();
  draftStatus();
});
el('draft-open').addEventListener('click', () => {
  if (retainedLocal) {
    const local = retainedLocal;
    retainedLocal = undefined;
    draft.protect();
    draft.stage(local);
    replace(local, -1, false);
    notice('Recovered the unsaved design from this tab.');
    return;
  }
  const local = draft.openLocal();
  if (!local) {
    notice('No readable local draft is available.');
    return;
  }
  replace(local, -1, false);
  notice('Local draft opened.');
});
window.addEventListener('storage', event => {
  if (event.key === STORAGE_KEY || event.key === null) {
    draft.observeStorage();
    draftStatus();
  }
});
window.addEventListener('pagehide', () => {
  if (savedTimer) writeDesign();
  replay.cancel();
  cancelAnimationFrame(renderFrame);
  renderFrame = 0;
  completed = undefined;
  renderDirty = true;
});
window.addEventListener('pageshow', requestPaint);

function label() {
  return currentPreset < 0 ? modes[design.mode] : presets[currentPreset]!.name;
}

function projectionKey({ locks: _locks, density: _density, palette: _palette, ...inputs }: Design) {
  return JSON.stringify(inputs);
}

function paint(preview: Preview) {
  const { design: shown, pattern } = preview;
  const scale = Math.min(1.7, Math.max(.8, stage.clientWidth / W * devicePixelRatio));
  const redraw = !rendered || rendered.pattern !== pattern || rendered.design.density !== shown.density || rendered.scale !== scale;
  rendered = { ...preview, scale };
  if (redraw) {
    paintGarment(canvas, shown, pattern, scale);
    drawDemo();
  }
  canvas.setAttribute('aria-label', preview.label + ', knitted sweater in ' + shown.palette + ' colours');
  const level = Math.min(4, Math.floor((shown.ugly + 12) / 25));
  el('ugly-level').textContent = shown.ugly + ' · ' + levelNames[level];
  el('ugly-score').textContent = pattern.score + ' / 100';
  el('metrics').textContent = 'Fictional score · ' + pattern.metrics[0] + '% marked stitches · ' + pattern.metrics[1] + '% collisions · ' + pattern.metrics[2] + ' yarn clashes';
  el('design-name').textContent = preview.label;
  if (knitState === 'ready') el('stage-label').textContent = 'SEED ' + shown.seed + ' / ' + String(shown.colors.length) + ' YARNS';
  lifeStatus();
}

function repaint() {
  renderFrame = 0;
  if (completed) {
    const preview = completed;
    completed = undefined;
    paint(preview);
    return;
  }
  if (!renderDirty) {
    if (rendered) paint(rendered);
    return;
  }
  renderDirty = false;
  const snapshot = structuredClone(design);
  const title = label();
  const key = projectionKey(snapshot);
  const cachedPattern = rendered?.key === key ? rendered.pattern : undefined;
  if (cachedPattern || snapshot.mode !== 2) {
    paint({ design: snapshot, label: title, key, pattern: cachedPattern ?? generate(snapshot) });
    return;
  }

  const revision = renderRevision;
  let inFrame = true;
  replay.request(lifeSource(snapshot), () => lifeStart(snapshot.life, snapshot.seed), snapshot.gen, board => {
    if (revision !== renderRevision) return;
    const preview = { design: snapshot, label: title, key, pattern: generate(snapshot, board) };
    if (inFrame) paint(preview);
    else {
      completed = preview;
      requestPaint();
    }
  });
  inFrame = false;
}

function requestPaint() {
  if (!renderFrame) renderFrame = requestAnimationFrame(repaint);
}

function designChanged() {
  imports.cancel();
  replay.cancel();
  if (design.mode !== 2) replay.clear();
  renderRevision++;
  renderDirty = true;
  completed = undefined;
  lifeStatus();
  requestPaint();
}

function changed() {
  currentPreset = -1;
  presetSelect.value = '-1';
  designChanged();
  persist();
}

function options(select: HTMLSelectElement, values: readonly string[], namesAsValues = false) {
  select.replaceChildren(...values.map((name, i) => new Option(name, namesAsValues ? name : String(i))));
}

options(presetSelect, presets.map(p => p.name));
presetSelect.append(new Option('Custom design', '-1'));
options(modeSelect, modes);
options(paletteSelect, Object.keys(palettes), true);

const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role=tab]')];
function showTab(index: number, focus = false) {
  tabs.forEach((tab, i) => {
    tab.setAttribute('aria-selected', String(index === i));
    tab.tabIndex = index === i ? 0 : -1;
    el(tab.getAttribute('aria-controls')!).hidden = i !== index;
  });
  if (focus) tabs[index]!.focus();
}
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => showTab(i));
  tab.addEventListener('keydown', event => {
    const map: Record<string, number> = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 };
    const next = map[event.key];
    if (next !== undefined) { event.preventDefault(); showTab(next, true); }
  });
});

const fold = el('fold-studio');
fold.addEventListener('click', () => {
  const collapsed = el('studio-settings').classList.toggle('collapsed');
  fold.setAttribute('aria-expanded', String(!collapsed));
  fold.textContent = collapsed ? 'Expand' : 'Collapse';
});

const explanationsText = el('explanation');
function drawDemo() {
  if (!rendered || !el('demo').parentElement?.hasAttribute('open')) return;
  const { design, pattern } = rendered;
  const demo = el<HTMLCanvasElement>('demo');
  const c = demo.getContext('2d')!;
  const scale = 3;
  const auto = design.mode === 1 ? elementary(design.rule, design.initial, design.seed, 72, 30) : null;
  for (let y = 0; y < 30; y++) for (let x = 0; x < 72; x++) {
    c.fillStyle = design.colors[auto ? auto[y * 72 + x]! : cellAt(pattern, x, y)]!;
    c.fillRect(x * scale, y * scale, scale, scale);
  }
  if (design.mode === 1) {
    explanationsText.textContent = explanations[1]! + ' Rule ' + design.rule + ' is ' + design.rule.toString(2).padStart(8, '0') + ' in binary, listed from 111 to 000.';
  }
}
el('demo').parentElement?.addEventListener('toggle', drawDemo);

function swatches() {
  const swatchArea = el('swatches');
  swatchArea.replaceChildren(...design.colors.map((color, i) => {
    const swatch = document.createElement('div');
    swatch.className = 'swatch';
    const yarn = document.createElement('div');
    yarn.className = 'yarn-surface';
    const picker = document.createElement('input');
    picker.type = 'color';
    picker.className = 'yarn-color';
    picker.value = color;
    picker.setAttribute('aria-label', 'Yarn ' + (i + 1));
    picker.addEventListener('input', () => {
      design.colors[i] = picker.value;
      drawEditor();
      changed();
    });
    yarn.append(picker);
    yarn.insertAdjacentHTML('beforeend', '<svg aria-hidden="true" viewBox="0 0 64 43" preserveAspectRatio="none"><path d="M-7 11Q16 3 35 1M-6 17Q18 7 59 1M-6 23Q29 9 67 5M-6 28Q29 15 68 10M-5 34Q29 20 69 16M-3 40Q30 27 70 21M-4 46Q31 32 69 27M17 46Q42 36 68 32M37 46 68 38" fill="none" stroke="#fff4e7" stroke-width="2.1"/></svg>');
    const lock = document.createElement('button');
    lock.type = 'button';
    lock.className = 'lock';
    const status = () => {
      lock.setAttribute('aria-label', (design.locks[i] ? 'Unlock' : 'Lock') + ' yarn ' + (i + 1));
      lock.setAttribute('aria-pressed', String(design.locks[i]));
      lock.textContent = design.locks[i] ? 'Locked' : 'Lock';
    };
    lock.addEventListener('click', () => {
      design.locks[i] = !design.locks[i];
      status();
      changed();
    });
    status();
    swatch.append(yarn, lock);
    return swatch;
  }));
}

function sync() {
  modeSelect.value = String(design.mode);
  presetSelect.value = String(currentPreset);
  paletteSelect.value = design.palette;
  el<HTMLInputElement>('ugly').value = String(design.ugly);
  el<HTMLInputElement>('density').value = String(design.density);
  el('density-value').textContent = String(design.density);
  el<HTMLInputElement>('seed').value = String(design.seed);
  swatches();
  buildSettings();
  designChanged();
}

function replace(next: Design, index = -1, edit = true) {
  closeStroke?.();
  replay.clear();
  stopLife();
  finishKnit(false);
  design = next;
  currentPreset = index;
  undoStack = [];
  redoStack = [];
  resetZoom();
  sync();
  if (edit) persist();
  else {
    if (draft.status !== 'shared' && location.hash.startsWith('#d=')) {
      history.replaceState(null, '', location.pathname + location.search);
    }
    draftStatus();
  }
}

presetSelect.addEventListener('change', () => {
  const i = Number(presetSelect.value);
  if (i >= 0) replace(preset(i), i);
});
modeSelect.addEventListener('change', () => {
  stopLife();
  finishKnit(false);
  design.mode = Number(modeSelect.value) as Mode;
  buildSettings();
  changed();
});

function range(id: string, label: string, min: number, max: number, value: number) {
  return `<label class="setting range" for="${id}">${label}<output id="${id}-value">${value}</output><input type="range" id="${id}" min="${min}" max="${max}" value="${value}"></label>`;
}
const choices = (id: string, title: string) => `<label class="setting">${title}<select id="${id}"></select></label>`;
function bindRange(id: string, update: (value: number) => void) {
  el<HTMLInputElement>(id).addEventListener('input', event => {
    const value = Number((event.target as HTMLInputElement).value);
    el(id + '-value').textContent = String(value);
    update(value);
    changed();
  });
}

function bindSelect(id: string, values: readonly string[], value: number, update: (value: number) => void) {
  const select = el<HTMLSelectElement>(id);
  options(select, values);
  select.value = String(value);
  select.addEventListener('change', () => {
    update(Number(select.value));
    changed();
  });
}

function buildSettings() {
  closeStroke?.();
  closeStroke = undefined;
  explanationsText.textContent = explanations[design.mode]!;
  if (design.mode === 0 || design.mode === 4) {
    optionPanel.innerHTML = range('motif', 'Motif density', 20, 100, design.motif) + range('repeat', 'Repetition', 1, 4, design.repeat)
      + `<label class="line-option"><input id="symmetry" type="checkbox" ${design.symmetry ? 'checked' : ''}> Mirror alternate motifs</label>`;
    bindRange('motif', v => { design.motif = v; });
    bindRange('repeat', v => { design.repeat = v; });
    el<HTMLInputElement>('symmetry').addEventListener('change', event => {
      design.symmetry = (event.target as HTMLInputElement).checked;
      changed();
    });
  } else if (design.mode === 1) {
    optionPanel.innerHTML = '<div class="two">' + choices('rule-preset', 'Rule preset') + '<label class="setting">Rule (0–255)<input id="rule" type="number" min="0" max="255" inputmode="numeric"></label></div>' + choices('initial', 'Starting row');
    const select = el<HTMLSelectElement>('rule-preset');
    const number = el<HTMLInputElement>('rule');
    const syncRule = () => {
      number.value = String(design.rule);
      select.value = String(rulePresets.includes(design.rule) ? design.rule : -1);
    };
    select.replaceChildren(...rulePresets.map(rule => new Option(String(rule), String(rule))), new Option('Custom', '-1'));
    syncRule();
    select.addEventListener('change', () => {
      if (select.value !== '-1') { design.rule = Number(select.value); syncRule(); changed(); }
      else number.focus();
    });
    number.addEventListener('input', () => {
      if (number.value && number.validity.valid) {
        design.rule = Number(number.value);
        select.value = String(rulePresets.includes(design.rule) ? design.rule : -1);
        changed();
      }
    });
    number.addEventListener('change', syncRule);
    bindSelect('initial', initialNames, design.initial, v => { design.initial = v; });
  } else if (design.mode === 2) {
    optionPanel.innerHTML = choices('life-seed', 'Starting colony') +
      '<div class="action-row"><button type="button" class="outline" id="life-play">Play</button><button type="button" class="outline" id="life-step">Step</button><button type="button" class="quiet" id="life-restart">Restart</button><output id="generation"></output><span id="life-pending" role="status" hidden></span></div>';
    bindSelect('life-seed', lifeNames, design.life, value => { stopLife(); design.life = value; design.gen = 0; lifeStatus(); });
    el('life-play').addEventListener('click', () => {
      if (lifeTimer) stopLife();
      else {
        if (design.gen === MAX_GENERATION) {
          design.gen = 0;
          changed();
        }
        lifeTimer = window.setInterval(() => {
          if (matchesLifePreview()) lifeStep();
        }, 380);
        lifeStatus();
      }
    });
    el('life-step').addEventListener('click', () => { stopLife(); lifeStep(); });
    el('life-restart').addEventListener('click', () => { stopLife(); design.gen = 0; lifeStatus(); changed(); });
    lifeStatus();
  } else if (design.mode === 3) {
    optionPanel.innerHTML = choices('fractal', 'Recursive form') + range('depth', 'Recursion depth', 1, design.fractal < 2 ? 6 : 7, design.depth);
    bindSelect('fractal', fractalNames, design.fractal, v => {
      design.fractal = v;
      const slider = el<HTMLInputElement>('depth');
      slider.max = v < 2 ? '6' : '7';
      design.depth = Math.min(design.depth, Number(slider.max));
      slider.value = String(design.depth);
      el('depth-value').textContent = String(design.depth);
    });
    bindRange('depth', v => { design.depth = v; });
  } else buildEditor();
}

function matchesLifePreview() {
  const shown = rendered?.design;
  return shown?.mode === 2 && shown.gen === design.gen && lifeSource(shown) === lifeSource(design);
}

function lifeStatus() {
  const output = document.getElementById('generation');
  if (output) {
    const shown = rendered?.design;
    const generation = shown?.mode === 2 ? 'Generation ' + shown.gen : '';
    if (output.textContent !== generation) output.textContent = generation;
    const pending = el('life-pending');
    pending.hidden = design.mode !== 2 || matchesLifePreview();
    const status = pending.hidden ? '' : 'Preparing generation ' + design.gen + '…';
    if (pending.textContent !== status) pending.textContent = status;
    el('life-play').textContent = lifeTimer ? 'Pause' : 'Play';
  }
}
function stopLife() {
  if (lifeTimer && design.mode === 2 && !matchesLifePreview()) {
    // Drop queued playback work and finish only the last accepted target while paused.
    replay.cancel();
    completed = undefined;
    renderRevision++;
    renderDirty = true;
    requestPaint();
  }
  window.clearInterval(lifeTimer);
  lifeTimer = 0;
  lifeStatus();
}
function lifeStep() {
  if (design.gen >= MAX_GENERATION) { stopLife(); return; }
  design.gen++;
  lifeStatus();
  changed();
}

function buildEditor() {
  editorCursor.x = Math.min(editorCursor.x, design.tileWidth - 1);
  editorCursor.y = Math.min(editorCursor.y, design.tileHeight - 1);
  optionPanel.innerHTML = `<div class="editor">
    <div class="paint-colors" id="paint-colors" role="group" aria-label="Paint yarn"></div>
    <div class="action-row" role="group" aria-label="Paint tools">
      <button class="outline" type="button" data-tool="paint">Paint</button><button class="outline" type="button" data-tool="erase">Erase</button><button class="outline" type="button" data-tool="fill">Fill</button>
    </div>
    <canvas id="grid" tabindex="0" role="img" aria-label="Repeat tile editor. Arrow keys move the cursor and Space applies the selected tool."></canvas>
    <div class="action-row">
      <label><input id="mirror-x" type="checkbox" ${mirrorX ? 'checked' : ''}> Horizontal mirror</label><label><input id="mirror-y" type="checkbox" ${mirrorY ? 'checked' : ''}> Vertical mirror</label>
    </div>
    <div class="two">
      <label class="setting">Tile width<input id="tile-width" type="number" min="6" max="24" value="${design.tileWidth}"></label>
      <label class="setting">Tile height<input id="tile-height" type="number" min="6" max="24" value="${design.tileHeight}"></label>
    </div>
    <div class="action-row">
      <button class="outline" id="undo" type="button">Undo</button><button class="outline" id="redo" type="button">Redo</button><button class="quiet" id="clear" type="button">Clear tile</button>
    </div>
  </div>`;
  const editor = el<HTMLCanvasElement>('grid');
  el('paint-colors').replaceChildren(...design.colors.map((_, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', 'Paint with yarn ' + (i + 1));
    button.addEventListener('click', () => { brush = i; tool = 'paint'; drawEditor(); });
    return button;
  }));
  document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach(button => button.addEventListener('click', () => {
    tool = button.dataset.tool as typeof tool;
    drawEditor();
  }));
  el<HTMLInputElement>('mirror-x').addEventListener('change', event => { mirrorX = (event.target as HTMLInputElement).checked; });
  el<HTMLInputElement>('mirror-y').addEventListener('change', event => { mirrorY = (event.target as HTMLInputElement).checked; });
  for (const [id, key] of [['tile-width','tileWidth'], ['tile-height','tileHeight']] as const) {
    const control = el<HTMLInputElement>(id);
    control.addEventListener('change', () => {
      if (control.value && control.validity.valid) {
        design[key] = Number(control.value);
        editorCursor.x = Math.min(editorCursor.x, design.tileWidth - 1);
        editorCursor.y = Math.min(editorCursor.y, design.tileHeight - 1);
        drawEditor();
        changed();
      } else control.value = String(design[key]);
    });
  }
  const stroke = new PointerStroke();
  let captured: number | undefined;
  let previous: { x: number; y: number } | null = null;
  function paintPointer(event: PointerEvent) {
    const rect = editor.getBoundingClientRect();
    const x = Math.floor((event.clientX - rect.left) / rect.width * design.tileWidth);
    const y = Math.floor((event.clientY - rect.top) / rect.height * design.tileHeight);
    if (x < 0 || x >= design.tileWidth || y < 0 || y >= design.tileHeight) { previous = null; return; }
    editorCursor = { x, y };
    const from = previous ?? editorCursor;
    const steps = Math.max(1, Math.abs(x - from.x), Math.abs(y - from.y));
    for (let i = 0; i <= steps; i++) {
      brushAt(Math.round(from.x + (x - from.x) * i / steps), Math.round(from.y + (y - from.y) * i / steps));
    }
    previous = editorCursor;
    drawEditor();
    changed();
  }
  editor.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !stroke.start(event.pointerId, design.tile)) return;
    captured = event.pointerId;
    editor.setPointerCapture(event.pointerId);
    paintPointer(event);
  });
  editor.addEventListener('pointermove', event => {
    if (stroke.owns(event.pointerId) && editor.hasPointerCapture(event.pointerId) && tool !== 'fill') paintPointer(event);
  });
  function finishStroke(pointer: number) {
    const before = stroke.finish(pointer);
    if (!before) return;
    captured = undefined;
    previous = null;
    if (editor.hasPointerCapture(pointer)) editor.releasePointerCapture(pointer);
    remember(before);
    drawEditor();
  }
  closeStroke = () => { if (captured !== undefined) finishStroke(captured); };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    editor.addEventListener(type, event => finishStroke(event.pointerId));
  }
  editor.addEventListener('focus', drawEditor);
  editor.addEventListener('blur', drawEditor);
  editor.addEventListener('keydown', event => {
    const vectors: Record<string, [number, number]> = { ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1] };
    const vector = vectors[event.key];
    if (vector) {
      editorCursor.x = clamp(editorCursor.x + vector[0], 0, design.tileWidth - 1);
      editorCursor.y = clamp(editorCursor.y + vector[1], 0, design.tileHeight - 1);
    } else if (event.key === ' ' || event.key === 'Enter') {
      const prior = [...design.tile];
      brushAt(editorCursor.x, editorCursor.y);
      remember(prior);
      changed();
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') tileHistory(event.shiftKey);
    else return;
    event.preventDefault();
    drawEditor();
  });
  el('undo').addEventListener('click', () => tileHistory(false));
  el('redo').addEventListener('click', () => tileHistory(true));
  el('clear').addEventListener('click', () => {
    const prior = [...design.tile];
    design.tile.fill(0);
    remember(prior);
    drawEditor();
    changed();
  });
  drawEditor();
}

function remember(before: number[]) {
  if (before.some((ink, i) => ink !== design.tile[i])) {
    if (undoStack.length >= 50) undoStack.shift();
    undoStack.push(before);
    redoStack = [];
  }
}

function tileHistory(redo: boolean) {
  const previous = (redo ? redoStack : undoStack).pop();
  if (previous) {
    (redo ? undoStack : redoStack).push(design.tile);
    design.tile = previous;
    drawEditor();
    changed();
  }
}

function brushAt(x: number, y: number) {
  const width = design.tileWidth, height = design.tileHeight;
  const color = tool === 'erase' ? 0 : brush;
  const points: [number, number][] = [[x,y]];
  if (mirrorX) points.push([width - 1 - x, y]);
  if (mirrorY) points.push([x, height - 1 - y]);
  if (mirrorX && mirrorY) points.push([width - 1 - x, height - 1 - y]);
  for (const [u, v] of points) {
    if (tool !== 'fill') { design.tile[v * TILE + u] = color; continue; }
    const before = design.tile[v * TILE + u]!;
    if (before === color) continue;
    const fill: [number, number][] = [[u, v]];
    for (let item = fill.pop(); item; item = fill.pop()) {
      const [a, b] = item;
      if (a < 0 || b < 0 || a >= width || b >= height || design.tile[b * TILE + a] !== before) continue;
      design.tile[b * TILE + a] = color;
      fill.push([a - 1,b],[a + 1,b],[a,b - 1],[a,b + 1]);
    }
  }
}

function drawEditor() {
  const grid = document.getElementById('grid') as HTMLCanvasElement | null;
  if (!grid) return;
  const cell = 16;
  const width = design.tileWidth * cell, height = design.tileHeight * cell;
  if (grid.width !== width || grid.height !== height) { grid.width = width; grid.height = height; }
  const c = grid.getContext('2d')!;
  c.strokeStyle = '#ede4cf63';
  c.lineWidth = 1;
  for (let y = 0; y < design.tileHeight; y++) for (let x = 0; x < design.tileWidth; x++) {
    c.fillStyle = design.colors[design.tile[y * TILE + x]!]!;
    c.fillRect(x * cell, y * cell, cell, cell);
    c.strokeRect(x * cell + .5, y * cell + .5, cell, cell);
  }
  if (document.activeElement === grid) {
    const x = editorCursor.x * cell, y = editorCursor.y * cell;
    c.lineWidth = 2;
    c.strokeStyle = '#fff';
    c.strokeRect(x + 2, y + 2, cell - 4, cell - 4);
    c.strokeStyle = '#2c1e19';
    c.strokeRect(x + .5, y + .5, cell - 1, cell - 1);
  }
  [...el('paint-colors').children].forEach((button, i) => {
    (button as HTMLButtonElement).style.backgroundColor = design.colors[i]!;
    button.setAttribute('aria-pressed', String(brush === i));
  });
  document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.tool === tool)));
  el<HTMLButtonElement>('undo').disabled = !undoStack.length;
  el<HTMLButtonElement>('redo').disabled = !redoStack.length;
}

const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));
el<HTMLInputElement>('ugly').addEventListener('input', event => {
  design.ugly = Number((event.target as HTMLInputElement).value);
  changed();
});
el('worse').addEventListener('click', () => {
  if (design.ugly === 100) design.seed = nextSeed(design.seed);
  else design.ugly = Math.min(100, design.ugly + 17);
  el<HTMLInputElement>('seed').value = String(design.seed);
  el<HTMLInputElement>('ugly').value = String(design.ugly);
  changed();
});
paletteSelect.addEventListener('change', () => {
  design.palette = paletteSelect.value as Palette;
  design.colors = design.colors.map((current, i) => design.locks[i] ? current : palettes[design.palette][i]!);
  swatches();
  drawEditor();
  changed();
});
el<HTMLInputElement>('density').addEventListener('input', event => {
  design.density = Number((event.target as HTMLInputElement).value);
  el('density-value').textContent = String(design.density);
  changed();
});
const seedInput = el<HTMLInputElement>('seed');
seedInput.addEventListener('change', () => {
  if (seedInput.value && seedInput.validity.valid) {
    design.seed = Number(seedInput.value);
    changed();
  } else seedInput.value = String(design.seed);
});

function shuffleYarns() {
  const names = Object.keys(palettes) as Palette[];
  design.colors = design.colors.map((current, i) => {
    if (design.locks[i]) return current;
    const key = names[Math.floor(hash(design.seed, i, 917) * names.length)]!;
    return palettes[key][i]!;
  });
  swatches();
  drawEditor();
}

el('shuffle').addEventListener('click', () => {
  design.seed = nextSeed(design.seed);
  seedInput.value = String(design.seed);
  shuffleYarns();
  changed();
});
el('randomize').addEventListener('click', () => {
  design.seed = nextSeed(design.seed);
  design.mode = Math.floor(hash(design.seed, 0, 7) * 5) as Mode;
  design.initial = Math.floor(hash(design.seed, 1, 7) * 4);
  design.fractal = Math.floor(hash(design.seed, 2, 7) * 4);
  design.motif = 30 + Math.floor(hash(design.seed, 3, 7) * 70);
  design.rule = rulePresets[Math.floor(hash(design.seed, 4, 7) * rulePresets.length)]!;
  design.gen = 0;
  stopLife();
  shuffleYarns();
  sync();
  changed();
});

type Point = { x: number; y: number };
let zoom = 1, pan: Point = { x: 0, y: 0 };
const touch = new Map<number, Point>();

function applyZoom() {
  const x = stage.clientWidth * (zoom - 1) / 2, y = stage.clientHeight * (zoom - 1) / 2;
  pan = { x: clamp(pan.x, -x, x), y: clamp(pan.y, -y, y) };
  wrap.style.transform = `translate(${pan.x}px,${pan.y}px) scale(${zoom})`;
  stage.classList.toggle('zoomed', zoom > 1);
  el<HTMLButtonElement>('zoom-out').disabled = zoom === 1;
  el<HTMLButtonElement>('zoom-reset').disabled = zoom === 1;
  el<HTMLButtonElement>('zoom-in').disabled = zoom === 4;
}

function zoomTo(value: number, anchor: Point = { x: 0, y: 0 }) {
  const old = zoom;
  zoom = clamp(value, 1, 4);
  pan = { x: anchor.x - (anchor.x - pan.x) * zoom / old, y: anchor.y - (anchor.y - pan.y) * zoom / old };
  applyZoom();
}

function resetZoom() {
  zoom = 1;
  pan = { x: 0, y: 0 };
  applyZoom();
}

el('zoom-in').addEventListener('click', () => zoomTo(zoom * 1.5));
el('zoom-out').addEventListener('click', () => zoomTo(zoom / 1.5));
el('zoom-reset').addEventListener('click', resetZoom);
stage.addEventListener('pointerdown', event => {
  if (zoom === 1 || event.button !== 0) return;
  stage.setPointerCapture(event.pointerId);
  touch.set(event.pointerId, { x: event.clientX, y: event.clientY });
  stage.classList.add('dragging');
});
stage.addEventListener('pointermove', event => {
  const previous = touch.get(event.pointerId);
  if (!previous) return;
  const next = { x: event.clientX, y: event.clientY };
  const other = [...touch].find(([id]) => id !== event.pointerId)?.[1];
  if (other) {
    const old = Math.hypot(previous.x - other.x, previous.y - other.y);
    const current = Math.hypot(next.x - other.x, next.y - other.y);
    const bounds = stage.getBoundingClientRect();
    if (old > 4) zoomTo(zoom * current / old, { x: (previous.x + other.x) / 2 - bounds.x - bounds.width / 2, y: (previous.y + other.y) / 2 - bounds.y - bounds.height / 2 });
  }
  pan.x += (next.x - previous.x) / (other ? 2 : 1);
  pan.y += (next.y - previous.y) / (other ? 2 : 1);
  touch.set(event.pointerId, next);
  applyZoom();
});
for (const name of ['pointerup','pointercancel','lostpointercapture'] as const) stage.addEventListener(name, event => {
  touch.delete(event.pointerId);
  if (!touch.size) stage.classList.remove('dragging');
});
stage.addEventListener('keydown', event => {
  const arrows: Record<string, [number, number]> = { ArrowLeft: [28,0], ArrowRight: [-28,0], ArrowUp: [0,28], ArrowDown: [0,-28] };
  const vector = arrows[event.key];
  if (event.key === '+' || event.key === '=') zoomTo(zoom * 1.5);
  else if (event.key === '-') zoomTo(zoom / 1.5);
  else if (event.key === '0') resetZoom();
  else if (vector && zoom > 1) {
    pan.x += vector[0];
    pan.y += vector[1];
    applyZoom();
  } else return;
  event.preventDefault();
});
new ResizeObserver(() => { applyZoom(); requestPaint(); }).observe(stage);

const thread = document.querySelector<SVGElement>('#thread')!;
const threadYarn = document.querySelector<SVGPathElement>('#thread-yarn')!;
const needle = document.querySelector<SVGPathElement>('#thread-needle')!;
const knitButton = el('knit');
const speedInput = el<HTMLInputElement>('knit-speed');
const soundInput = el<HTMLInputElement>('sound');
let knitState: 'ready' | 'playing' | 'paused' | 'done' = 'ready';
let progress = 0, knitFrame = 0, lastKnit = 0, lastRow = -1;
let audio: AudioContext | undefined;
const rows = 92;

function knitStatus() {
  const titles = { ready: 'Knit it', playing: 'Pause', paused: 'Resume', done: 'Replay' };
  knitButton.textContent = titles[knitState];
  el<HTMLButtonElement>('skip').disabled = knitState === 'ready' || knitState === 'done';
  thread.toggleAttribute('hidden', knitState === 'ready' || knitState === 'done');
}

function needleSound(row: number) {
  if (!soundInput.checked || !audio || audio.state !== 'running' || row % 2 !== 0) return;
  const osc = audio.createOscillator(), gain = audio.createGain();
  const now = audio.currentTime;
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(1310 + hash(design.seed, row, 0) * 340, now);
  osc.frequency.exponentialRampToValueAtTime(540, now + .039);
  gain.gain.setValueAtTime(.034, now);
  gain.gain.exponentialRampToValueAtTime(.0001, now + .056);
  osc.connect(gain).connect(audio.destination);
  osc.start(now);
  osc.stop(now + .06);
}

function enableAudio() {
  if (!soundInput.checked || typeof AudioContext === 'undefined') return;
  audio ??= new AudioContext();
  void audio.resume().catch(() => undefined);
}

function knitMask() {
  const row = Math.min(rows - 1, Math.floor(progress));
  const rowHeight = 573 / rows, bottom = 671 - row * rowHeight;
  const top = bottom - rowHeight;
  const amount = progress % 1;
  const turn = row % 2 === 0;
  const edge = (turn ? amount : 1 - amount) * 100;
  const y0 = top / H * 100, y1 = bottom / H * 100;
  canvas.style.clipPath = turn
    ? `polygon(0 ${y0}%, ${edge}% ${y0}%, ${edge}% ${y1}%, 100% ${y1}%, 100% 100%, 0 100%)`
    : `polygon(0 ${y1}%, ${edge}% ${y1}%, ${edge}% ${y0}%, 100% ${y0}%, 100% 100%, 0 100%)`;
  const x = W * edge / 100;
  const hasWool = (x > 286 && x < 716) || (bottom > 229 && bottom < 590 && x > 110 && x < 890);
  thread.style.visibility = hasWool ? 'visible' : 'hidden';
  if (rendered) {
    threadYarn.setAttribute('stroke', rendered.design.colors[cellAt(rendered.pattern, Math.floor(x / 8), rows - row)]!);
  }
  threadYarn.setAttribute('d', `M${x - 3} ${top + 2}q27 -14 49 1t62 -4`);
  needle.setAttribute('d', `M${x - 4} ${top + 4}l43 -13`);
  el('stage-label').textContent = 'KNITTING · ROW ' + (row + 1) + ' / ' + rows;
  if (row !== lastRow) {
    needleSound(row);
    lastRow = row;
  }
}

function knitTick(time: number) {
  if (!lastKnit) lastKnit = time;
  progress += Math.min(49, time - lastKnit) / (125 - Number(speedInput.value) * 23);
  lastKnit = time;
  if (progress >= rows) { finishKnit(true); return; }
  knitMask();
  knitFrame = requestAnimationFrame(knitTick);
}

function finishKnit(done: boolean) {
  cancelAnimationFrame(knitFrame);
  canvas.style.clipPath = '';
  knitState = done ? 'done' : 'ready';
  if (done) el('stage-label').textContent = 'CAST OFF · ' + rows + ' COURSES';
  else el('stage-label').textContent = 'SEED ' + design.seed + ' / 5 YARNS';
  knitStatus();
}

knitButton.addEventListener('click', () => {
  if (knitState === 'playing') {
    cancelAnimationFrame(knitFrame);
    knitState = 'paused';
  } else if (reduced.matches) {
    finishKnit(true);
    return;
  } else {
    enableAudio();
    if (knitState !== 'paused') { progress = 0; lastRow = -1; }
    knitState = 'playing';
    lastKnit = 0;
    knitMask();
    knitFrame = requestAnimationFrame(knitTick);
  }
  knitStatus();
});
el('skip').addEventListener('click', () => finishKnit(true));
soundInput.addEventListener('change', enableAudio);
reduced.addEventListener('change', () => { if (reduced.matches && ['playing', 'paused'].includes(knitState)) finishKnit(true); });

function save(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 12000);
}

document.querySelectorAll<HTMLButtonElement>('[data-export]').forEach(button => button.addEventListener('click', async () => {
  const type = button.dataset.export;
  const filename = 'knit-happens-' + type;
  const snapshot = structuredClone(design);
  const title = label();
  if (type === 'json') {
    save(new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' }), filename + '.json');
    return;
  }
  const cachedPattern = rendered?.key === projectionKey(snapshot) ? rendered.pattern : undefined;
  button.disabled = true;
  try {
    await new Promise(resolve => requestAnimationFrame(resolve));
    const board = !cachedPattern && snapshot.mode === 2
      ? await new Promise<Uint8Array>(resolve => new LifeReplay().request(
        lifeSource(snapshot), () => lifeStart(snapshot.life, snapshot.seed), snapshot.gen, resolve))
      : undefined;
    const active = cachedPattern ?? generate(snapshot, board);
    const image = type === 'chart' ? makeChart(snapshot, active, title) : type === 'postcard'
      ? makePostcard(snapshot, active, title)
      : garmentPreview(snapshot, active, 3);
    const png = await new Promise<Blob | null>(resolve => image.toBlob(resolve, 'image/png'));
    if (!png) throw new Error('PNG unavailable');
    save(png, filename + '.png');
    notice('Your ' + type + ' is ready.');
  } catch {
    notice('The export could not be created.');
  } finally { button.disabled = false; }
}));

const importInput = el<HTMLInputElement>('import');
el('import-button').addEventListener('click', () => importInput.click());
importInput.addEventListener('change', async () => {
  const file = importInput.files?.[0];
  if (!file) return;
  importInput.value = '';
  const request = imports.begin();
  try {
    if (file.size > 32000) throw new Error('Configuration files must be under 32 KB.');
    const next = validate(JSON.parse(await file.text()));
    if (!imports.isCurrent(request)) return;
    openPreview(next, 'imported');
    notice('Design imported.');
  } catch (error) {
    if (imports.isCurrent(request)) {
      notice(error instanceof Error ? error.message : 'The configuration could not be opened.');
    }
  }
});

el('share-design').addEventListener('click', async () => {
  const url = location.origin + location.pathname + '#d=' + shareCode(design);
  const revision = renderRevision;
  const address = location.href;
  const isCurrent = () => revision === renderRevision && address === location.href;
  try {
    await navigator.clipboard.writeText(url);
    if (isCurrent()) notice('Design link copied.');
  } catch {
    if (!isCurrent()) return;
    history.replaceState(null, '', url);
    notice('Copy the design link from your address bar.');
  }
});
el('reset').addEventListener('click', () => {
  replace(defaults(), 0);
  notice('Restored Grandma’s Algorithm.');
});
function openPreview(next: Design, source: 'shared' | 'imported') {
  if (savedTimer) writeDesign();
  if (draft.status !== 'shared' && draft.status !== 'imported' && draft.dirty) {
    retainedLocal = structuredClone(design);
  }
  draft.openPreview(source);
  replace(next, -1, false);
}

window.addEventListener('hashchange', () => {
  if (location.hash.startsWith('#d=')) {
    try { openPreview(readCode(location.hash.slice(3)), 'shared'); }
    catch { notice('This design link could not be opened.'); }
  }
});

sync();
resetZoom();
draftStatus();
if (startingNote) notice(startingNote);
