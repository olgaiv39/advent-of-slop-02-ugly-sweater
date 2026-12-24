module.exports = async ({page,assert})=>{
  const mode=page.locator('#mode');
  const current=await mode.inputValue();
  const next=await mode.locator('option').evaluateAll((choices,value)=>choices.find(item=>item.value!==value)?.value,current);
  assert.notEqual(next,undefined);
  await mode.selectOption(next);
  await page.waitForFunction(()=>localStorage.getItem('knit-happens-design-v1')!==null);
  await page.reload();
  await mode.waitFor();
  assert.equal(await mode.inputValue(),next);
  await page.addInitScript(()=>{
    for(const name of ['getItem','setItem'])Storage.prototype[name]=()=>{throw new DOMException('Storage blocked','SecurityError');};
  });
  await page.reload();
  await mode.selectOption(next);
  assert.equal(await mode.inputValue(),next);
  assert.ok(await page.locator('#sweater').isVisible());
};
