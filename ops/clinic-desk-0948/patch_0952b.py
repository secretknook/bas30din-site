# 0.9.52b: in demo clinics hide only numbers that came through WhatsApp (reception-added patients stay visible).
import sys
p = sys.argv[1] + '/src/domain/state.ts'; s = open(p).read()
NEW = """  /* 0952-mask */ if ((s as any).maskPhones) { const wa = new Set((await q.query<any>('SELECT phone FROM wa_contacts WHERE clinic_id = $1', [C])).map((r: any) => String(r.phone).replace(/\\D/g, '').slice(-10)));
    const mk = (v: any) => { const d = String(v || '').replace(/\\D/g, '').slice(-10); return d.length === 10 ? d.slice(0, 2) + '••• ••' + d.slice(7) : v; };
    const isWa = (v: any) => wa.has(String(v || '').replace(/\\D/g, '').slice(-10));
    for (const p of patients as any[]) { if (p.phone && isWa(p.phone)) p.phone = mk(p.phone); if (/^\\+\\d{10,}$/.test(p.name || '')) p.name = '+91 ' + mk(p.name); }
    for (const c of calls as any[]) { if (c.phone) c.phone = mk(c.phone); if (/^\\+?\\d{10,}$/.test(c.name || '')) c.name = mk(c.name); }
    for (const b of bills as any[]) if (b.cust && b.cust.phone && isWa(b.cust.phone)) b.cust.phone = mk(b.cust.phone); }
"""
if '0952b' in s: print('state.ts already 0952b'); sys.exit(0)
if '/* 0952-mask */' in s:
  i = s.index('  /* 0952-mask */'); j = s.index('  const live = {\n', i); s = s[:i] + NEW.replace('0952-mask', '0952b-mask') + s[j:]
else:
  a = '  const live = {\n'; assert a in s; s = s.replace(a, NEW.replace('0952-mask', '0952b-mask') + a, 1)
open(p, 'w').write(s); print('state.ts 0952b patched')
