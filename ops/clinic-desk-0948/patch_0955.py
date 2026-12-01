# 0.9.55: keep the demo "hide numbers" setting when settings load
import sys
p = sys.argv[1] + '/src/domain/settings.ts'; s = open(p).read()
if '0955-mask' in s: print('settings.ts already 0955'); sys.exit(0)
a = "    ...(typeof (s as any).country === 'string' ? { country: (s as any).country } : {}),"
assert a in s
s = s.replace(a, a + " /* 0955-mask */ ...(typeof (s as any).maskPhones === 'boolean' ? { maskPhones: (s as any).maskPhones } : {}),", 1)
open(p, 'w').write(s); print('settings.ts 0955 patched')
