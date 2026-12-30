const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const url = process.env.STUDIO_URL || 'http://127.0.0.1:4173/advent-of-slop-02-ugly-sweater/';
const downloads = path.resolve('studio-downloads');
const issues = [];

async function eventually(fn, attempts = 50) {
  for (let i = 0; i < attempts; i++) {
    try { const result = await fn(); if (result) return result; } catch {}
    await wait(120);
  }
  throw new Error('Timed out waiting for ' + fn);
}

async function browser() {
  const port = await eventually(async () => {
    const file = await fs.readFile(path.join(process.env.STUDIO_CHROME_PROFILE, 'DevToolsActivePort'), 'utf8');
    return file.split('\n')[0];
  }, 250);
  const tabs = await eventually(async () => (await fetch(`http://127.0.0.1:${port}/json/list`)).json(), 150);
  const ws = new WebSocket(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl);
  const pending = new Map();
  let next = 0;
  ws.addEventListener('message', event => {
    const data = JSON.parse(event.data);
    if (data.id && pending.has(data.id)) {
      const { resolve, reject } = pending.get(data.id);
      if (data.error) reject(new Error(JSON.stringify(data.error)));
      else resolve(data.result);
      pending.delete(data.id);
    }
    if (data.method === 'Runtime.exceptionThrown') issues.push(data.params.exceptionDetails.text + ' ' + data.params.exceptionDetails.exception?.description);
    if (data.method === 'Network.responseReceived' && data.params.response.url.startsWith(url) && data.params.response.status >= 400) issues.push(data.params.response.url + ' ' + data.params.response.status);
  });
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++next;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  async function evaluate(expression) {
    const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  }
  async function view(width, height, mobile = false) {
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await call('Emulation.setTouchEmulationEnabled', { enabled: mobile });
  }
  async function shot(file, format = 'jpeg') {
    await evaluate('document.fonts.ready.then(() => true)');
    const photo = await call('Page.captureScreenshot', format === 'jpeg' ? { format, quality: 81 } : { format });
    await fs.writeFile(file, Buffer.from(photo.data, 'base64'));
  }
  await call('Runtime.enable');
  await call('Network.enable');
  await call('Page.enable');
  return { ws, call, evaluate, view, shot };
}

(async () => {
  await fs.mkdir('screenshots', { recursive: true });
  await fs.mkdir(downloads, { recursive: true });
  const { ws, call, evaluate: e, view, shot } = await browser();
  const click = selector => e(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const query = (selector, expression) => e(`(el => ${expression})(document.querySelector(${JSON.stringify(selector)}))`);
  const set = (selector, val, event = 'change') => e(`(() => {
    const field = document.querySelector(${JSON.stringify(selector)});
    field.value = ${JSON.stringify(String(val))};
    field.dispatchEvent(new Event(${JSON.stringify(event)}, { bubbles: true }));
  })()`);
  const ready = () => e('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))');
  const current = () => e('JSON.parse(localStorage.getItem("knit-happens-design-v1"))');
  const canvas = () => query('#sweater', 'el.toDataURL("image/webp", .9)');
  const preset = async i => { await set('#preset', i); await ready(); };
  const nav = async (target = url) => {
    await call('Page.navigate', { url: target });
    await eventually(() => e('document.querySelector("#preset")?.options.length > 8 && document.querySelector("#sweater").width > 500'));
    await ready();
  };
  const attrs = (selector, key) => query(selector, `el.getAttribute(${JSON.stringify(key)})`);
  const readPng = async (name, width, height) => {
    const png = await eventually(() => fs.readFile(path.join(downloads, 'knit-happens-' + name + '.png')), 100);
    assert.equal(png.readUInt32BE(16), width);
    assert.equal(png.readUInt32BE(20), height);
    assert(png.length >= 10000);
    return png;
  };
  try {
    await view(1440, 900);
    await nav();
    assert.equal(await e('document.title'), 'Knit Happens — The Algorithmic Knitting Studio');
    assert.equal(await attrs('advent-badge', 'day'), '2');
    assert.equal(await attrs('advent-badge', 'name'), 'Ugly Sweater');
    assert(await e(`(() => {
      const badge = document.querySelector('advent-badge').shadowRoot;
      const button = badge.querySelector('.share');
      button.click();
      const ready = [...badge.querySelectorAll('.menu a')].filter(a => a.href).length === 4 && badge.querySelector('.menu button').textContent === 'Copy link';
      button.click();
      return ready;
    })()`));
    await preset(0);
    const images = [];
    if (!process.env.STUDIO_URL) await shot('screenshots/desktop.jpg');
    for (const [i, name] of [[0,'nordic'],[1,'cellular'],[7,'maximum']]) {
      await preset(i);
      if (!process.env.STUDIO_URL) {
        const image = await canvas();
        images.push(image);
        await e(`(() => {
          const stage = document.querySelector('.stage');
          window.captureStyle = document.createElement('style');
          captureStyle.textContent = 'main{width:100%;margin:0;padding:0}.masthead,.view-title,.knitting,.studio,footer,advent-badge{display:none}.workspace{display:block;margin:0}.view{position:static}.stage{width:100vw;height:100vh;max-height:none;aspect-ratio:auto}.stage-label{display:none}';
          document.head.append(captureStyle);
        })()`);
        await view(950, 706);
        await ready();
        await shot('screenshots/' + name + '.jpg');
        await e('captureStyle.remove()');
        await view(1440, 900);
        await ready();
      }
    }
    await preset(0);
    for (const [width, height] of [[1440,900],[1280,800],[768,1024],[390,844],[375,667]]) {
      const mobile = width < 500;
      await view(width, height, mobile);
      await ready();
      const layout = await e(`(() => {
        const stage = document.querySelector('.stage').getBoundingClientRect();
        const controls = document.querySelector('.studio').getBoundingClientRect();
        return [document.documentElement.scrollWidth, stage.x, stage.right, stage.width, controls.width];
      })()`);
      assert(layout[0] <= width && layout[1] >= 0 && layout[2] <= width);
      assert(layout[3] / (layout[3] + layout[4]) > (width >= 1280 ? .64 : .43), JSON.stringify({ width, height, layout }));
      if (width >= 1280) assert(await query('.knitting', 'el.getBoundingClientRect().bottom <= innerHeight'));
      if (!process.env.STUDIO_URL && width === 390) await shot('screenshots/mobile.jpg');
    }
    await click('#fold-studio');
    assert.equal(await attrs('#fold-studio', 'aria-expanded'), 'false');
    await click('#fold-studio');
    await click('#zoom-in');
    assert(await query('#stage', 'el.classList.contains("zoomed")'));
    await query('#stage', 'el.focus()');
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
    assert.match(await query('#garment-wrap', 'el.style.transform'), /translate\(-28px/);
    await click('#zoom-reset');

    if (!process.env.STUDIO_URL) {
      await view(1200, 630);
      await e(`(() => {
        const images = ${JSON.stringify(images)};
        document.body.insertAdjacentHTML('beforeend', '<div id="lookbook"><header><b>WINTER WORKSHOP / VOL. 02</b><h1>Knit Happens<span>.</span></h1><p>The Algorithmic Knitting Studio</p></header><div class="lineup"></div></div>');
        document.head.insertAdjacentHTML('beforeend', '<style>html,body{overflow:hidden}main,advent-badge{visibility:hidden}#lookbook{position:absolute;inset:23px;margin:0;border:1px solid #aa987a;height:584px;text-align:center;background:#e8dfcd;padding:13px 15px;color:#273c30}#lookbook b,#lookbook figcaption{font:700 13px Courier New;letter-spacing:2px;color:#873836}#lookbook h1{font-size:76px;margin:6px 0 2px}#lookbook p{font:italic 22px Georgia;margin:5px 0}#lookbook .lineup{display:grid;grid-template-columns:repeat(3,1fr);margin:7px 0}#lookbook figure{margin:0;min-width:0}#lookbook figure+figure{border-left:1px dashed #aa987a}#lookbook img{width:100%;height:378px;object-fit:contain;filter:drop-shadow(3px 8px 6px #3920203f)}#lookbook figcaption{margin-top:-17px}</style>');
        ['NORDIC GEOMETRY','CHRISTMAS IN BINARY','ABSOLUTELY UNWEARABLE'].forEach((name, i) => {
          const figure = document.createElement('figure');
          const picture = new Image(); picture.src = images[i];
          const caption = document.createElement('figcaption'); caption.textContent = name;
          figure.append(picture, caption);
          document.querySelector('.lineup').append(figure);
        });
        return Promise.all([...document.images].map(img => img.decode()));
      })()`);
      await shot('public/preview.png', 'png');
      const p = await fs.readFile('public/preview.png');
      assert.deepEqual([p.readUInt32BE(16),p.readUInt32BE(20)], [1200,630]);
      console.log('Captured desktop, mobile, three colourwork presets, and the 1200 × 630 social view.');
    }
    await view(1440, 900);
    await nav();
    await preset(0);
    const reference = await canvas();
    const seen = new Set([reference]);
    for (const index of [1,6,4,2,8]) {
      await preset(index);
      seen.add(await canvas());
    }
    assert.equal(seen.size, 6);
    await preset(0);
    assert.equal(await canvas(), reference);
    const baseline = Number((await query('#ugly-score', 'el.textContent')).split('/')[0]);
    await set('#ugly', 100, 'input');
    await ready();
    assert(Number((await query('#ugly-score', 'el.textContent')).split('/')[0]) > baseline);
    assert.notEqual(await canvas(), reference);
    const worse = await canvas();
    await click('#worse');
    await ready();
    assert.notEqual(await canvas(), worse);
    await preset(1);
    await set('#rule', 54, 'input');
    await set('#initial', 1);
    await ready();
    assert.notEqual(await canvas(), reference);
    await preset(6);
    const generation = await query('#generation', 'el.textContent');
    await click('#life-step');
    assert.notEqual(await query('#generation', 'el.textContent'), generation);
    await click('#life-play');
    await eventually(async () => (await query('#generation', 'el.textContent')) === 'Generation 6');
    await click('#life-play');
    const paused = await query('#generation', 'el.textContent');
    await wait(480);
    assert.equal(await query('#generation', 'el.textContent'), paused);

    await click('#tab-yarn');
    await click('.lock');
    await set('.yarn-color', '#333666', 'input');
    await eventually(async () => (await current())?.colors[0] === '#333666');
    await click('#shuffle');
    await eventually(async () => (await current())?.seed !== 73);
    assert.equal((await current()).colors[0], '#333666');
    await set('#seed', 2026);
    await eventually(async () => (await current())?.seed === 2026);
    const seeded = await current();
    await click('#randomize');
    await eventually(async () => (await current())?.seed !== 2026);
    const randomised = await current();

    await click('#tab-pattern');
    await preset(8);
    await set('#tile-width', 8);
    await click('[aria-label="Paint with yarn 5"]');
    await e(`(() => {
      const grid = document.querySelector('#grid');
      grid.focus();
      grid.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    })()`);
    await eventually(async () => (await current())?.tile[0] === 4);
    await click('#undo');
    await eventually(async () => (await current())?.tile[0] === 0);
    await click('#redo');
    await eventually(async () => (await current())?.tile[0] === 4);
    await click('#mirror-x');
    await click('#mirror-y');
    await click('[data-tool=erase]');
    await query('#grid', 'el.focus()');
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    await eventually(async () => (await current())?.tile[0] === 0);
    await click('[aria-label="Paint with yarn 3"]');
    await click('[data-tool=fill]');
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    await eventually(async () => (await current())?.tile[0] === 2);
    await click('#clear');
    await eventually(async () => (await current())?.tile.every(v => v === 0));

    await view(390, 844, true);
    await ready();
    await click('[aria-label="Paint with yarn 2"]');
    await query('#grid', 'el.scrollIntoView({block:"end"})');
    const touch = await query('#grid', '(() => {const r = el.getBoundingClientRect();return {x:r.x+r.width*.5,y:r.y+r.height*.89};})()');
    await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touch] });
    await call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await eventually(async () => (await current())?.tile.some(v => v === 1));

    await view(1440, 900);
    await preset(0);
    await click('#knit');
    await eventually(() => query('#sweater', 'el.style.clipPath.startsWith("polygon")'));
    await click('#knit');
    assert.equal(await query('#knit', 'el.textContent'), 'Resume');
    const mask = await query('#sweater', 'el.style.clipPath');
    await wait(140);
    assert.equal(await query('#sweater', 'el.style.clipPath'), mask);
    await click('#knit');
    await click('#skip');
    assert.equal(await query('#knit', 'el.textContent'), 'Replay');
    assert.equal(await query('#sweater', 'el.style.clipPath'), '');
    assert.equal(await query('#sound', 'el.checked'), false);
    await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await click('#knit');
    assert.equal(await query('#knit', 'el.textContent'), 'Replay');

    await call('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
    await click('#tab-finish');
    await click('[data-export=json]');
    const jsonFile = path.join(downloads, 'knit-happens-json.json');
    const json = await eventually(() => fs.readFile(jsonFile, 'utf8'));
    const exported = JSON.parse(json);
    assert.equal(exported.mode, 0);
    assert.equal(exported.colors.length, 5);
    for (const [name, w, h] of [['sweater',3000,2229],['postcard',1800,1260],['chart',1616,1949]]) {
      await click('[data-export=' + name + ']');
      const png = await readPng(name, w, h);
      if (name === 'chart' && !process.env.STUDIO_URL) await fs.writeFile('screenshots/printable-chart.png', png);
    }
    const alpha = await e(`(async () => {
      const image = new Image();
      image.src = document.querySelector('#sweater').toDataURL();
      await image.decode();
      const copy = document.createElement('canvas');
      const c = copy.getContext('2d'); c.drawImage(image, 0, 0);
      return c.getImageData(0,0,1,1).data[3];
    })()`);
    assert.equal(alpha, 0);
    const importData = { ...seeded, seed: 414141, ugly: 75 };
    const customFile = path.join(downloads, 'custom.json');
    await fs.writeFile(customFile, JSON.stringify(importData));
    const { root } = await call('DOM.getDocument');
    const { nodeId } = await call('DOM.querySelector', { nodeId: root.nodeId, selector: '#import' });
    await call('DOM.setFileInputFiles', { nodeId, files: [customFile] });
    await eventually(async () => (await query('#seed', 'el.value')) === '414141');
    await click('#draft-save');
    if ((await query('#draft-save', 'el.textContent')) === 'Replace local draft') await click('#draft-save');
    await eventually(async () => (await current())?.seed === 414141);
    await call('Page.navigate', { url: 'about:blank' });
    await nav();
    assert.equal(await query('#ugly', 'el.value'), '75');
    assert.equal(await query('#seed', 'el.value'), '414141');
    await click('#tab-yarn');
    await click('#randomize');
    await eventually(async () => (await current())?.seed !== 414141);
    assert.notEqual((await current()).seed, randomised.seed);

    await click('#tab-finish');
    await call('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'], origin: new URL(url).origin });
    await click('#share-design');
    await eventually(() => query('#notice', 'el.textContent.includes("copied") || el.textContent.includes("address bar")'));
    const share = await e('location.hash ? location.href : navigator.clipboard.readText()');
    assert.match(share, /#d=/);
    const shared = await current();
    await click('#reset');
    await eventually(async () => (await current())?.seed === 2412);
    await call('Page.navigate', { url: 'about:blank' });
    await nav(share);
    assert.equal(await query('#seed', 'el.value'), String(shared.seed));
    assert.equal(await query('#ugly', 'el.value'), String(shared.ugly));
    await click('#tab-finish');
    const invalid = path.join(downloads, 'invalid.json');
    await fs.writeFile(invalid, '{"version": 1}');
    const dom = await call('DOM.getDocument');
    const file = await call('DOM.querySelector', { nodeId: dom.root.nodeId, selector: '#import' });
    await call('DOM.setFileInputFiles', { nodeId: file.nodeId, files: [invalid] });
    await eventually(() => query('#notice', 'el.textContent.includes("Invalid setting")'));
    await click('#reset');
    await eventually(async () => (await current())?.seed === 2412);
    assert.deepEqual(issues, []);
    console.log('Six unique modes, all five viewport sizes, Advent sharing, zoom, ugliness, palette locks, Life controls, touch painting, history, animation, three PNGs, JSON validation, persistence and design links passed.');
  } finally { ws.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
