const {readFile} = require('node:fs/promises');
const {configurations} = require('../tests/fixtures/historical-v1.json');
const key = 'knit-happens-design-v1';
const readDraft = page => page.evaluate(storageKey => localStorage.getItem(storageKey), key);
const waitForSave = (page, settings) => page.waitForFunction(([storageKey,expected]) => {
  const saved = JSON.parse(localStorage.getItem(storageKey));
  return saved && Object.entries(expected).every(([name,value]) => saved[name] === value);
}, [key, settings]);
const generation = (page, value) => page.waitForFunction(gen => {
  const output = document.querySelector('#generation');
  return output?.textContent === 'Generation ' + gen && document.querySelector('#life-pending')?.hidden;
}, value);

async function exportChart(page, whileExporting) {
  const download = page.waitForEvent('download');
  if (whileExporting) {
    await page.evaluate(() => {
      document.querySelector('[data-export=chart]').click();
      document.querySelector('#worse').click();
    });
  } else await page.locator('[data-export=chart]').click();
  return readFile(await (await download).path());
}

module.exports = async ({page, assert, base, touch}) => {
  const mode = page.locator('#mode');
  const current = await mode.inputValue();
  const next = await mode.locator('option').evaluateAll((choices,value) => choices.find(item => item.value !== value)?.value,current);
  assert.notEqual(next,undefined);
  await mode.selectOption(next);
  await waitForSave(page, {mode:Number(next)});
  await page.reload();
  await mode.waitFor();
  assert.equal(await mode.inputValue(),next);
  const local = await readDraft(page);

  await page.context().grantPermissions(['clipboard-read','clipboard-write'],{origin:base.origin});
  const address = page.url();
  await page.locator('#tab-finish').click();
  const share = page.locator('#share-design');
  if (touch) await share.tap();
  else await share.click();
  const message = page.locator('#notice');
  await message.waitFor();
  assert.equal(await message.textContent(),'Design link copied.');
  const link = new URL(await page.evaluate(() => navigator.clipboard.readText()));
  assert.equal(link.origin,base.origin);
  assert.equal(link.pathname,base.pathname);
  assert.match(link.hash,/^#d=.+$/);
  assert.equal(page.url(),address);
  assert.equal(await readDraft(page),local);
  await page.locator('#tab-pattern').click();

  const high = new URL(base);
  high.hash = 'd=' + configurations[2].share;
  await page.evaluate(fragment => {
    Object.defineProperty(navigator,'clipboard',{value:{writeText:() => new Promise((_,reject) => {
      window.rejectClipboard = reject;
    })},configurable:true});
    document.querySelector('#share-design').click();
    location.hash = fragment;
  },high.hash);
  await generation(page,512);
  await page.evaluate(async () => {
    window.rejectClipboard(new DOMException('Denied','NotAllowedError'));
    await new Promise(resolve => requestAnimationFrame(resolve));
  });
  assert.equal(new URL(page.url()).hash,high.hash);
  assert.equal(await readDraft(page),local);
  const highFrame = await page.locator('#sweater').evaluate(canvas => canvas.toDataURL());
  // Enter and leave playback in one task, before the first interval can tick.
  await page.locator('#life-play').evaluate(button => { button.click(); button.click(); });
  await generation(page,0);
  assert.notEqual(await page.locator('#sweater').evaluate(canvas => canvas.toDataURL()), highFrame);
  await page.locator('#life-step').click();
  await generation(page,1);
  await page.locator('#life-restart').click();
  await generation(page,0);
  assert.equal(await readDraft(page),local);
  await page.locator('#draft-save').click();
  assert.equal(await page.locator('#draft-save').textContent(),'Replace local draft');
  assert.equal(await readDraft(page),local);
  await page.locator('#draft-cancel').click();
  await page.locator('#draft-open').click();
  assert.equal(await mode.inputValue(),next);
  assert.equal(await readDraft(page),local);

  await page.goto(high.href);
  await generation(page,512);
  await page.locator('#draft-save').click();
  await page.locator('#draft-save').click();
  await waitForSave(page,{mode:2,gen:512,seed:777});

  const custom = new URL(base);
  custom.hash = 'd=' + configurations[3].share;
  await page.goto(custom.href);
  await page.locator('#grid').waitFor();
  await page.locator('[aria-label="Paint with yarn 5"]').click();
  if (touch) {
    await page.locator('#grid').tap({position:{x:12,y:12}});
    assert.equal(await page.locator('#undo').isEnabled(),true);
  } else {
    const grid = page.locator('#grid');
    await grid.scrollIntoViewIfNeeded();
    const bounds = await grid.boundingBox();
    assert.ok(bounds);
    await page.mouse.move(bounds.x + bounds.width/12,bounds.y + bounds.height/8);
    await page.mouse.down();
    await grid.dispatchEvent('pointerup',{pointerId:99});
    assert.equal(await page.locator('#undo').isEnabled(),false);
    await page.mouse.move(bounds.x + bounds.width/3,bounds.y + bounds.height/8,{steps:5});
    await page.mouse.up();
    assert.equal(await page.locator('#undo').isEnabled(),true);
    await page.locator('#undo').click();
    assert.equal(await page.locator('#redo').isEnabled(),true);
    await page.locator('#redo').click();
    await page.locator('#tab-finish').click();
    const expected = await exportChart(page,false);
    const duringEdit = await exportChart(page,true);
    assert.deepEqual(duringEdit,expected);
    const afterEdit = await exportChart(page,false);
    assert.notDeepEqual(afterEdit,expected);

    await page.locator('#tab-pattern').click();
    const corner = await grid.boundingBox();
    assert.ok(corner);
    await grid.click({position:{x:corner.width-4,y:corner.height-4}});
    await page.locator('#preset').selectOption('8');
    await grid.press('Space');
    await page.locator('#tab-finish').click();
    const downloaded = page.waitForEvent('download');
    await page.locator('[data-export=json]').click();
    const tile = JSON.parse(await readFile(await (await downloaded).path(),'utf8'));
    assert.equal(tile.tile[(tile.tileHeight-1)*24+tile.tileWidth-1],4);
    assert.equal(tile.tile[575],0);
  }

  if (!touch) {
    await page.locator('#draft-open').click();
    const beforeImport = await readDraft(page);
    await page.evaluate(() => {
      const original = File.prototype.text;
      const reads = new Map();
      File.prototype.text = function () {
        if (!this.name.startsWith('controlled-')) return original.call(this);
        return new Promise(resolve => reads.set(this.name,resolve));
      };
      window.controlledImports = reads;
    });
    const input = page.locator('#import');
    for (const name of ['controlled-before.json','controlled-after.json']) {
      await input.setInputFiles({name,mimeType:'application/json',buffer:Buffer.from('{}')});
      await page.waitForFunction(filename => controlledImports.has(filename),name);
    }
    await page.evaluate(save => controlledImports.get('controlled-after.json')(save),configurations[2].save);
    await page.waitForFunction(() => document.querySelector('#seed').value === '777'
      && document.querySelector('#draft-message').textContent.includes('imported design'));
    await page.evaluate(async save => {
      controlledImports.get('controlled-before.json')(save);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    },configurations[0].save);
    assert.equal(await page.locator('#seed').inputValue(),'777');
    assert.equal(await readDraft(page),beforeImport);
  }

  // Keep the original blocked-read and blocked-write smoke checks.
  await page.addInitScript(() => {
    for (const name of ['getItem','setItem']) Storage.prototype[name] = () => {
      throw new DOMException('Storage blocked','SecurityError');
    };
  });
  await page.reload();
  await mode.selectOption(next);
  assert.equal(await mode.inputValue(),next);
  assert.ok(await page.locator('#sweater').isVisible());
  assert.match(await page.locator('#draft-message').textContent(),/storage is unavailable/);
};
