# 0.9.56: (1) fonts, pictures and style files are kept by the browser; (2) look-ups send only their answer, not the whole clinic again
import sys
R = sys.argv[1]
p = R + '/src/server.ts'; s = open(p).read()
if '0956-cache' not in s:
  a = "header('cache-control', rel.startsWith('dist/') ? 'public, max-age=31536000, immutable' : 'no-store')"
  assert a in s
  s = s.replace(a, "header('cache-control', rel.startsWith('dist/') ? 'public, max-age=31536000, immutable' : /^(fonts|img)\\//.test(rel) ? 'public, max-age=2592000' : /^css\\//.test(rel) ? 'public, max-age=3600' : 'no-store') /* 0956-cache */", 1)
  open(p, 'w').write(s); print('server.ts 0956 patched')
else: print('server.ts already 0956')
d = R + '/src/api/desk.ts'; t = open(d).read()
if '0956-lite' not in t:
  a = "  if (b.lite && name === 'v8_draft_save') return res;"
  assert a in t
  t = t.replace(a, "  /* 0956-lite */ if (!res.error && /^v8_(credits|msgs|chats|chat|msg_log|reviews|doc_padimg|activity)$/.test(name)) return res; // look-ups change nothing\n" + a, 1)
  open(d, 'w').write(t); print('desk.ts 0956 patched')
else: print('desk.ts already 0956')
