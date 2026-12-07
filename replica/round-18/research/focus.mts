import { launch, open } from '../../../tests/r13';
const b = await launch();
for (const how of ['click', 'enter']) {
  const o = await open(b, 'desk', '/');
  if (how === 'click') await o.page.evaluate(`(() => { const f = document.querySelectorAll('.archive .frame')[4]; f.scrollIntoView({ block: 'center' }); f.click(); })()`);
  else { await o.page.evaluate(`(() => { const f = document.querySelectorAll('.archive .frame')[4]; f.scrollIntoView({ block: 'center' }); f.focus(); })()`); await o.page.keyboard.press('Enter'); }
  await o.page.waitForTimeout(1000);
  const where = `(() => { const e = document.activeElement; return (e === document.body ? 'body' : (e.id || e.className || e.tagName).toString().slice(0, 30)) + (document.getElementById('lightbox').contains(e) ? ' [in]' : ' [OUT]'); })()`;
  const seq = [await o.page.evaluate(where)];
  for (let i = 0; i < 22; i++) { await o.page.keyboard.press('Tab'); await o.page.waitForTimeout(40); seq.push(await o.page.evaluate(where)); }
  console.log(how, seq.join(' > '));
  // Close and see where focus lands
  await o.page.keyboard.press('Escape'); await o.page.waitForTimeout(700);
  console.log('  after close:', await o.page.evaluate(where));
  await o.ctx.close();
}
await b.close();
