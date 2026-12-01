# 0.9.54: typed questions (doctor in?, timings, fees, address, my appointment, cancel/reschedule) answered from live data; unclear text gets the menu (at most once in 2 hours).
import sys
p = sys.argv[1] + '/src/domain/msgs.ts'; s = open(p).read()
if '0954-ask' in s: print('msgs.ts already 0954'); sys.exit(0)
a = "  const greeted = await helloReply(db, clinicId, clinic, phone, name, t, btn).catch(e => { console.error('hello', e); return false; });"
assert a in s
b = """  /* 0954-ask */ if (!btn && text && !HELLO.test(t)) { const wf = await import('./waflow.ts');
    if (await wf.askReply(db, clinicId, phone, name, String(text)).catch(e => { console.error('ask', e); return false; })) return true;
    const recent = await db.one<any>(`SELECT 1 FROM outbox WHERE clinic_id = $1 AND to_phone = $2 AND created_at > now() - interval '2 hours' LIMIT 1`, [clinicId, phone]).catch(() => null);
    if (!recent && await wf.welcome(db, clinicId, phone, name).catch(() => false)) return true;
    if (await wf.askAck(db, clinicId, phone, name).catch(() => false)) return true; }
""" + a
s = s.replace(a, b, 1); open(p, 'w').write(s); print('msgs.ts 0954 patched')
