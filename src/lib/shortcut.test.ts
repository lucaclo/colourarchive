import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { shortcutOrigin, shortcutPlist } from './shortcut';

test('shortcutOrigin: the address an iPad can reach, or none', () => {
  // The Mac app with "Let My iPad In" on.
  assert.equal(shortcutOrigin({ lanUrl: 'https://studio-mac.local:43443/', requestUrl: 'http://127.0.0.1:43210/api/shortcut', desktop: true }), 'https://studio-mac.local:43443');
  // The app with it off: its window's server is 127.0.0.1 only.
  assert.equal(shortcutOrigin({ requestUrl: 'http://127.0.0.1:43210/api/shortcut', desktop: true, hostName: 'studio-mac' }), null);
  // Opened on the iPad by the Mac's name: that name.
  assert.equal(shortcutOrigin({ requestUrl: 'https://studio-mac.local:4321/api/shortcut', desktop: false }), 'https://studio-mac.local:4321');
  // The dev server on this Mac: its Bonjour name, on the page's port.
  assert.equal(shortcutOrigin({ requestUrl: 'http://localhost:4443/api/shortcut', desktop: false, hostName: 'studio-mac' }), 'http://studio-mac.local:4443');
  assert.equal(shortcutOrigin({ requestUrl: 'http://localhost:4443/api/shortcut', desktop: false, hostName: null }), null);
});

const ORIGIN = 'https://studio-mac.local:43443';

test('shortcutPlist: links to the board, photos to the archive, each as this server', () => {
  const xml = shortcutPlist(ORIGIN);
  assert.ok(xml.includes(`<string>${ORIGIN}/api/upload</string>`));
  assert.ok(xml.includes(`<string>${ORIGIN}/api/inspiration/add</string>`));
  // Both requests name this server as Origin, which a production build needs for a form post.
  assert.equal(xml.split('<string>Origin</string>').length - 1, 2);
  // The photo goes up as a file field called photos, as Add & remove sends it.
  assert.match(xml, /<integer>5<\/integer>\s*<key>WFKey<\/key>[\s\S]*?<string>photos<\/string>[\s\S]*?<string>WFTokenAttachmentParameterState<\/string>/);
  // In the share sheet, for pictures and links.
  assert.ok(xml.includes('<string>ActionExtension</string>'));
  for (const c of ['WFImageContentItem', 'WFURLContentItem']) assert.ok(xml.includes(`<string>${c}</string>`), c);
  // Links first: a shared page's own pictures must never go to the archive.
  assert.ok(xml.indexOf('is.workflow.actions.detect.link') < xml.indexOf('is.workflow.actions.detect.images'));
  assert.equal(shortcutPlist(ORIGIN), xml, 'the same address makes the same file');
  assert.ok(!xml.includes('&') || xml.includes('&amp;'));
});

test('shortcutPlist: a property list macOS reads', { skip: process.platform !== 'darwin' }, () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'shortcut-')), 'a.plist');
  fs.writeFileSync(file, shortcutPlist(ORIGIN));
  assert.match(execFileSync('/usr/bin/plutil', ['-lint', file], { encoding: 'utf8' }), /OK/);
  fs.rmSync(path.dirname(file), { recursive: true, force: true });
});
