// One byte range from a Range header, for serveImage in server.mjs. Safari
// won't play a video (a moving photo's loop) from a server without ranges.
//
//   null              no range worth honouring: send the whole file (200)
//   'unsatisfiable'   starts past the end: 416
//   { start, end }    inclusive byte offsets: 206
//
// Only a single `bytes=` range. Several at once, or anything malformed, is
// ignored and the whole file sent, which RFC 9110 allows.

export function parseRange(header, size) {
  if (typeof header !== 'string') return null;
  const m = header.trim().match(/^bytes=(\d*)-(\d*)$/i);
  if (!m) return null;
  const [, a, b] = m;
  if (a === '' && b === '') return null;
  if (a === '') {
    // The last n bytes.
    const n = Number(b);
    if (n === 0 || size === 0) return 'unsatisfiable';
    return { start: Math.max(0, size - n), end: size - 1 };
  }
  const start = Number(a);
  if (b !== '' && Number(b) < start) return null;
  if (start >= size) return 'unsatisfiable';
  return { start, end: b === '' ? size - 1 : Math.min(Number(b), size - 1) };
}
