import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { blurbProfile, isCmykPrinterProfile } from './blurb-profile';

function cmyk(): Buffer {
  const b = Buffer.alloc(160);
  b.writeUInt32BE(b.length, 0);
  b.write('prtr', 12, 'latin1');
  b.write('CMYK', 16, 'latin1');
  b.write('acsp', 36, 'latin1');
  return b;
}

test('only a whole CMYK printer profile counts', () => {
  assert.equal(isCmykPrinterProfile(cmyk()), true);
  const rgb = cmyk(); rgb.write('RGB ', 16, 'latin1');
  assert.equal(isCmykPrinterProfile(rgb), false);
  assert.equal(isCmykPrinterProfile(cmyk().subarray(0, 150)), false, 'cut short');
  assert.equal(isCmykPrinterProfile(Buffer.from('<html>')), false);
});

test('Blurb’s profile downloads once, then comes from the data folder', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'blurb-icc-'));
  const file = path.join(dir, 'p.icc');
  let fetched = 0;
  const fetchImpl = (async () => { fetched++; return new Response(new Uint8Array(cmyk())); }) as typeof fetch;
  assert.ok((await blurbProfile({ file, fetchImpl }))?.equals(cmyk()));
  assert.ok((await blurbProfile({ file, fetchImpl }))?.equals(cmyk()));
  assert.equal(fetched, 1);
  await fs.rm(dir, { recursive: true, force: true });
});

test('a page that isn’t a profile, or no network, gives null and keeps nothing', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'blurb-icc-'));
  const file = path.join(dir, 'p.icc');
  const html = (async () => new Response('<html>moved</html>')) as typeof fetch;
  const offline = (async () => { throw new TypeError('fetch failed'); }) as typeof fetch;
  assert.equal(await blurbProfile({ file, fetchImpl: html }), null);
  assert.equal(await blurbProfile({ file, fetchImpl: offline }), null);
  await assert.rejects(fs.stat(file));
  await fs.rm(dir, { recursive: true, force: true });
});
