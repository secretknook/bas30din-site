# 0.9.52: demo clinics can hide patients' mobile numbers on screen (settings.maskPhones). The server keeps the full numbers.
import sys
R = sys.argv[1]
def patch(rel, pairs, mark):
  p = R + '/' + rel; s = open(p).read()
  if mark in s: print(rel, 'already patched'); return
  for a, b in pairs:
    assert a in s, (rel, a[:60]); s = s.replace(a, b, 1)
  open(p, 'w').write(s); print(rel, 'patched')
# 1) state: mask patient / call / walk-in numbers when the clinic says so
patch('src/domain/state.ts', [(
"  const live = {\n",
"""  /* 0952-mask */ if ((s as any).maskPhones) { const wa = new Set((await q.query<any>('SELECT phone FROM wa_contacts WHERE clinic_id = $1', [C])).map((r: any) => String(r.phone).replace(/\\D/g, '').slice(-10)));
    const mk = (v: any) => { const d = String(v || '').replace(/\\D/g, '').slice(-10); return d.length === 10 ? d.slice(0, 2) + '••• ••' + d.slice(7) : v; };
    const isWa = (v: any) => wa.has(String(v || '').replace(/\\D/g, '').slice(-10));
    for (const p of patients as any[]) { if (p.phone && isWa(p.phone)) p.phone = mk(p.phone); if (/^\\+\\d{10,}$/.test(p.name || '')) p.name = '+91 ' + mk(p.name); }
    for (const c of calls as any[]) { if (c.phone) c.phone = mk(c.phone); if (/^\\+?\\d{10,}$/.test(c.name || '')) c.name = mk(c.name); }
    for (const b of bills as any[]) if (b.cust && b.cust.phone && isWa(b.cust.phone)) b.cust.phone = mk(b.cust.phone); }
  const live = {
""")], '0952-mask')
# 2) settings: owner can switch it
patch('src/domain/actions.ts', [(
"    if (['en', 'hl'].includes(c0.lang)) s.defaultLang = c0.lang;",
"    if (['en', 'hl'].includes(c0.lang)) s.defaultLang = c0.lang;\n    /* 0952-maskcfg */ if (c0.maskPhones !== undefined && ctx.role === 'owner') (s as any).maskPhones = !!c0.maskPhones;")], '0952-maskcfg')
# 3) never save a hidden number over the real one
patch('src/api/desk.ts', [(
"    const handler = ACTIONS[name];",
"""    const handler = ACTIONS[name];
    /* 0952-unmask */ if (typeof b.phone === 'string' && b.phone.includes('•')) { const k = String(b.pid || b.id || b.key || ''); const real = k ? await db.one<any>('SELECT phone FROM patients WHERE clinic_id = $1 AND (key = $2 OR id = $2)', [u.clinic_id, k]).catch(() => null) : null; if (real?.phone) b.phone = String(real.phone).slice(-10); else delete b.phone; }""")], '0952-unmask')
