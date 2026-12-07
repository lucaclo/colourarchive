/** Screens of every page at desk, iPad and phone: `npx tsx shots.mts <dir>` */
import fs from 'node:fs';
import { launch, open } from '../../../tests/r13';

const DIR = process.argv[2] ?? 'node_modules/.cache/r18/shots-before';
fs.mkdirSync(DIR, { recursive: true });
const b = await launch();
const PAGES: [string, string][] = [
  ['archive', '/'], ['photo', '/#open'], ['inspiration', '/inspiration'], ['upload', '/upload'],
  ['book', '/book'], ['zine', '/book/zine'], ['scout', '/scout?at=51.5079,-0.0877&tz=Europe/London&n=London&d=2026-08-07&t=700&r=4'],
];
for (const size of ['desk', 'ipad', 'phone'] as const) {
  for (const [name, url] of PAGES) {
    const o = await open(b, size, url.replace('#open', ''), { wait: url.startsWith('/scout') ? 6000 : 1500 });
    await o.ctx.route('**/api/**', (r) => (r.request().method() === 'GET' ? r.fallback() : r.fulfill({ status: 204, body: '' })));
    if (url.includes('#open')) {
      await o.page.evaluate(`(() => { const f = document.querySelectorAll('.archive .frame')[4]; f.scrollIntoView({ block: 'center' }); f.click(); })()`);
      await o.page.waitForTimeout(1200);
    }
    await o.page.screenshot({ path: `${DIR}/${name}-${size}.png` });
    if (name === 'archive' || name === 'book' || name === 'inspiration' || name === 'upload') {
      await o.page.mouse.wheel(0, 1400); await o.page.waitForTimeout(1200);
      await o.page.screenshot({ path: `${DIR}/${name}-${size}-2.png` });
    }
    await o.ctx.close();
  }
}
await b.close();
console.log('shots in', DIR);
