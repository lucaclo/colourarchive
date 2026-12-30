import type { APIRoute } from 'astro';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import { SHORTCUT_NAME, shortcutOrigin, signedShortcut } from '../../lib/shortcut';
import { macApp } from '../../lib/updates-server';

export const prerender = false;

// "Add to Colour Archive" for /get's Get Shortcut (#174, lib/shortcut.ts).
//   GET ?probe   whether this server has an address an iPad can reach: { ok, ready }
//   GET          the signed Shortcut, made for that address

let hostName: string | null | undefined;
/** This Mac's Bonjour name, as the Mac app's certificate uses it (desktop/certs.cjs). */
function localHostName(): string | null {
  if (hostName !== undefined) return hostName;
  try {
    hostName = execFileSync('/usr/sbin/scutil', ['--get', 'LocalHostName'], { encoding: 'utf8' }).trim() || null;
  } catch {
    hostName = os.hostname().replace(/\.local$/i, '') || null;
  }
  return hostName;
}

export const GET: APIRoute = async ({ url }) => {
  // The Mac app's server (desktop/server.mjs) serves its window on 127.0.0.1 only.
  const desktop = macApp() !== null;
  const origin = shortcutOrigin({
    lanUrl: process.env.COLOUR_ARCHIVE_LAN_URL,
    requestUrl: url.href,
    desktop,
    hostName: desktop ? null : localHostName(),
  });
  if (url.searchParams.has('probe')) return json({ ok: true, ready: origin !== null });
  if (!origin) return json({ ok: false, error: 'No address an iPad can reach' }, 404);
  try {
    const file = await signedShortcut(origin);
    return new Response(new Uint8Array(file), {
      headers: {
        'content-type': 'application/octet-stream',
        'content-disposition': `attachment; filename="${SHORTCUT_NAME}.shortcut"`,
        'cache-control': 'no-store',
      },
    });
  } catch (err) {
    console.warn('[shortcut] not signed', err instanceof Error ? err.message : err);
    return json({ ok: false, error: 'The Shortcut couldn’t be signed' }, 503);
  }
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
