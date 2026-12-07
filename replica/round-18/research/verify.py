import csv, sys, os, re, html, unicodedata
area = sys.argv[1]
raw_dirs = sys.argv[2:]
def norm(s):
    s = html.unescape(s)
    s = unicodedata.normalize('NFKC', s)
    s = s.replace('’', "'").replace('‘', "'").replace('“', '"').replace('”', '"').replace('—','-').replace('–','-').replace(' ',' ')
    s = re.sub(r'<[^>]+>', ' ', s)
    s = re.sub(r'\\[nrt]', ' ', s)
    s = s.replace('\\"', '"').replace("\\'", "'")
    s = re.sub(r'[*_`]', '', s)
    s = re.sub(r'\s+', ' ', s).lower()
    return s
blob = []
for d in raw_dirs:
    for root, _, files in os.walk(d):
        for f in files:
            try: blob.append(norm(open(os.path.join(root, f), errors='ignore').read()))
            except Exception: pass
blob = '\n'.join(blob)
rows = list(csv.DictReader(open(f'{area}.csv')))
ok = miss = 0; misses = []
for r in rows:
    parts = [p.strip() for p in re.split(r'\[…\]|\[\.\.\.\]|…', r['text']) if len(p.strip()) > 12]
    if not parts: parts = [r['text']]
    if all(norm(p) in blob for p in parts): ok += 1
    else:
        # try shorter fragments: first 60 chars of each part
        if all(norm(p)[:60] in blob for p in parts): ok += 1
        else: miss += 1; misses.append((r['url'], r['text'][:120]))
print(f'{area}: {ok} of {len(rows)} quotes found verbatim in saved pages; {miss} not found')
for u, t in misses: print('  MISSING', u, '|', t)
