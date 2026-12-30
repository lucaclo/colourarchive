import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// Issue #174: "Add to Colour Archive", the share-sheet Shortcut /get offers
// when this Mac serves the page. Made here with this server's own address in
// it (a private address: it is never written into the repository, only into
// a temp folder), and signed by macOS (`shortcuts sign --mode anyone`) so an
// iPad or iPhone imports it with one tap. From the share sheet a link (a
// post, a page) goes to the Inspiration board, and anything else is taken as
// photos and goes to the archive, one request each: links first, because
// "get images" also finds the pictures on a shared web page.
//
// Each request names this server as its Origin: in the app's production
// build Astro refuses a form post whose Origin isn't its own
// (docs/known-issues.md, Astro), and src/middleware.ts takes it as its own.
// Away from home it needs the device token from #171.

export const SHORTCUT_NAME = 'Add to Colour Archive';
const SHORTCUTS_CLI = '/usr/bin/shortcuts';

/**
 * The origin the Shortcut sends to, or null when an iPad can't reach this
 * server: the home-network address the Mac app serves ("Let My iPad In"),
 * else the page's own when it was opened by its .local name, else this Mac's
 * Bonjour name on the page's port (the dev server listens on every
 * interface). The app's own window is served on 127.0.0.1 only.
 */
export function shortcutOrigin(o: { lanUrl?: string | null; requestUrl: string; desktop: boolean; hostName?: string | null }): string | null {
  if (o.lanUrl) {
    try {
      return new URL(o.lanUrl).origin;
    } catch { /* not an address: carry on */ }
  }
  const req = new URL(o.requestUrl);
  if (req.hostname.endsWith('.local')) return req.origin;
  if (o.desktop || !o.hostName) return null;
  return `${req.protocol}//${o.hostName}.local${req.port ? `:${req.port}` : ''}`;
}

// --- The Shortcut, as a property list --------------------------------------

type Plist = string | number | boolean | Plist[] | { [key: string]: Plist };
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function toXml(v: Plist, pad: string): string {
  if (typeof v === 'string') return `${pad}<string>${esc(v)}</string>`;
  if (typeof v === 'boolean') return `${pad}<${v}/>`;
  if (typeof v === 'number') return `${pad}<integer>${Math.trunc(v)}</integer>`;
  if (Array.isArray(v)) return v.length ? `${pad}<array>\n${v.map((x) => toXml(x, `${pad}  `)).join('\n')}\n${pad}</array>` : `${pad}<array/>`;
  const keys = Object.keys(v);
  if (!keys.length) return `${pad}<dict/>`;
  return `${pad}<dict>\n${keys.map((k) => `${pad}  <key>${esc(k)}</key>\n${toXml(v[k], `${pad}  `)}`).join('\n')}\n${pad}</dict>`;
}

/** Stable ids, so the same address always makes the same file. */
const uuid = (seed: string) => {
  const h = createHash('sha256').update(seed).digest('hex').toUpperCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
};
const text = (s: string): Plist => ({ Value: { string: s, attachmentsByRange: {} }, WFSerializationType: 'WFTextTokenString' });
const attachment = (value: Plist): Plist => ({ Value: value, WFSerializationType: 'WFTextTokenAttachment' });
const shortcutInput = () => attachment({ Type: 'ExtensionInput' });
const output = (uuidOf: string, name: string): Plist => attachment({ OutputUUID: uuidOf, OutputName: name, Type: 'ActionOutput' });
const repeatItem: Plist = { Type: 'Variable', VariableName: 'Repeat Item' };
/** A dictionary field: 0 text, 5 file. */
const fields = (items: Array<{ key: string; type: 0 | 5; value: Plist }>): Plist => ({
  Value: { WFDictionaryFieldValueItems: items.map((i) => ({ WFItemType: i.type, WFKey: text(i.key), WFValue: i.value })) },
  WFSerializationType: 'WFDictionaryFieldValue',
});
const action = (id: string, params: { [key: string]: Plist }): Plist => ({ WFWorkflowActionIdentifier: `is.workflow.actions.${id}`, WFWorkflowActionParameters: params });

/** The Shortcut's property list (XML), sending to `origin`. */
export function shortcutPlist(origin: string): string {
  const id = (name: string) => uuid(`${origin}:${name}`);
  const ifLinks = id('if-links');
  const eachLink = id('each-link');
  const eachPhoto = id('each-photo');
  const headers = fields([{ key: 'Origin', type: 0, value: text(origin) }]);
  const actions: Plist[] = [
    action('detect.link', { UUID: id('links'), WFInput: shortcutInput() }),
    action('conditional', {
      GroupingIdentifier: ifLinks, WFControlFlowMode: 0, WFCondition: 100,
      WFInput: { Type: 'Variable', Variable: output(id('links'), 'URLs') },
    }),
    action('repeat.each', { GroupingIdentifier: eachLink, WFControlFlowMode: 0, WFInput: output(id('links'), 'URLs') }),
    action('downloadurl', {
      UUID: id('post-link'), WFURL: `${origin}/api/inspiration/add`, WFHTTPMethod: 'POST', WFHTTPBodyType: 'JSON',
      WFJSONValues: fields([{
        key: 'url', type: 0,
        value: { Value: { string: '\uFFFC', attachmentsByRange: { '{0, 1}': repeatItem } }, WFSerializationType: 'WFTextTokenString' },
      }]),
      ShowHeaders: true, WFHTTPHeaders: headers,
    }),
    action('repeat.each', { GroupingIdentifier: eachLink, WFControlFlowMode: 2, UUID: id('each-link-end') }),
    action('conditional', { GroupingIdentifier: ifLinks, WFControlFlowMode: 1 }),
    action('detect.images', { UUID: id('photos'), WFInput: shortcutInput() }),
    action('repeat.each', { GroupingIdentifier: eachPhoto, WFControlFlowMode: 0, WFInput: output(id('photos'), 'Images') }),
    action('downloadurl', {
      UUID: id('post-photo'), WFURL: `${origin}/api/upload`, WFHTTPMethod: 'POST', WFHTTPBodyType: 'Form',
      // A file field: type 5, and its own serialisation (a text attachment is refused when signing).
      WFFormValues: fields([{ key: 'photos', type: 5, value: { Value: repeatItem, WFSerializationType: 'WFTokenAttachmentParameterState' } }]),
      ShowHeaders: true, WFHTTPHeaders: headers,
    }),
    action('repeat.each', { GroupingIdentifier: eachPhoto, WFControlFlowMode: 2, UUID: id('each-photo-end') }),
    action('conditional', { GroupingIdentifier: ifLinks, WFControlFlowMode: 2, UUID: id('if-links-end') }),
  ];
  const doc: Plist = {
    WFWorkflowActions: actions,
    WFWorkflowClientVersion: '2607.0.2',
    WFWorkflowMinimumClientVersion: 900,
    WFWorkflowMinimumClientVersionString: '900',
    WFWorkflowHasOutputFallback: false,
    WFWorkflowHasShortcutInputVariables: true,
    WFWorkflowIcon: { WFWorkflowIconGlyphNumber: 59511, WFWorkflowIconStartColor: 4282601983 },
    WFWorkflowImportQuestions: [],
    WFWorkflowInputContentItemClasses: ['WFImageContentItem', 'WFPhotoMediaContentItem', 'WFGenericFileContentItem', 'WFURLContentItem', 'WFSafariWebPageContentItem'],
    WFWorkflowOutputContentItemClasses: [],
    WFQuickActionSurfaces: [],
    WFWorkflowTypes: ['ActionExtension'],
  };
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
${toXml(doc, '')}
</plist>
`;
}

// --- Signed, on this Mac ---------------------------------------------------

const CACHE = path.join(os.tmpdir(), 'colour-archive-shortcut');

function run(file: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout: 90_000 }, (err, _stdout, stderr) => (err ? reject(new Error(String(stderr || err.message).trim())) : resolve()));
  });
}

/** The signed Shortcut for `origin`, made once and kept in a temp folder. Throws when macOS won't sign it. */
export async function signedShortcut(origin: string): Promise<Buffer> {
  const plist = shortcutPlist(origin);
  const key = createHash('sha256').update(plist).digest('hex').slice(0, 16);
  const signed = path.join(CACHE, `${key}.shortcut`);
  try {
    return await fs.readFile(signed);
  } catch { /* not made yet */ }
  await fs.mkdir(CACHE, { recursive: true, mode: 0o700 });
  const unsigned = path.join(CACHE, `${key}.unsigned.${process.pid}.shortcut`);
  const out = path.join(CACHE, `${key}.${process.pid}.shortcut`);
  await fs.writeFile(unsigned, plist, { mode: 0o600 });
  try {
    await run(SHORTCUTS_CLI, ['sign', '--mode', 'anyone', '--input', unsigned, '--output', out]);
    await fs.rename(out, signed);
  } finally {
    await fs.rm(unsigned, { force: true });
    await fs.rm(out, { force: true });
  }
  return fs.readFile(signed);
}
