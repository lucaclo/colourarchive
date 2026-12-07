import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pdfxFor, wantsPdfx } from './book-print';
import { TRIMS } from './book-pages';

// #170: only a Blurb size with bleed is a file for Blurb, so only it is PDF/X.
test('a Blurb size with bleed is PDF/X-3 on Blurb’s profile; nothing else is', async () => {
  const profile = Buffer.from('profile');
  const have = async () => profile;
  const other = Object.values(TRIMS).find((t) => t.service !== 'Blurb')!;
  assert.equal(wantsPdfx(TRIMS['blurb-land'], true), true);
  assert.equal(await pdfxFor(TRIMS['blurb-land'], false, have), null, 'no bleed: a PDF to look at');
  assert.equal(await pdfxFor(other, true, have), null, 'another printer');
  const x = await pdfxFor(TRIMS['blurb-land'], true, have);
  assert.equal(x?.outputProfile, profile);
  assert.equal(x?.identifier, 'Blurb_ICC_Profile.icc');
  assert.equal(await pdfxFor(TRIMS['blurb-land'], true, async () => null), null, 'no profile: a plain PDF');
});
