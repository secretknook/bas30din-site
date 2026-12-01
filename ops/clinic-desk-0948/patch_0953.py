# 0.9.53: hide WhatsApp numbers on the Messages screens too (demo clinics), owner can delete one chat or all chats.
import sys
R = sys.argv[1]
def patch(rel, pairs, mark):
  p = R + '/' + rel; s = open(p).read()
  if mark in s: print(rel, 'already', mark); return
  for a, b in pairs:
    assert a in s, (rel, a[:70]); s = s.replace(a, b, 1)
  open(p, 'w').write(s); print(rel, 'patched', mark)

# ---- desk.ts: one door for every Messages answer
patch('src/api/desk.ts', [
("    /* 0952-unmask */",
"""    /* 0953-tok */ { const toks = Object.entries(b).filter(([, v]) => typeof v === 'string' && /•.*#[0-9a-f]{8}$/.test(v as string)); if (toks.length) { const rows = await db.query<any>('SELECT phone FROM wa_contacts WHERE clinic_id = $1', [u.clinic_id]); for (const [k, v] of toks) { const h = String(v).slice(-8); const hit = rows.find((r: any) => tokHash(u.clinic_id, r.phone) === h); if (hit) b[k] = hit.phone; } } }
    /* 0953-loose */ for (const [k, v] of Object.entries(b)) if (typeof v === 'string' && /^\\d{2}••• ••\\d{3}$/.test(v)) { const rows = await db.query<any>('SELECT phone FROM wa_contacts WHERE clinic_id = $1', [u.clinic_id]); const m = rows.filter((r: any) => { const d = String(r.phone).replace(/\\D/g, '').slice(-10); return d.slice(0, 2) === v.slice(0, 2) && d.slice(7) === v.slice(-3); }); if (m.length === 1) b[k] = m[0].phone; }
    /* 0952-unmask */"""),
("        await handler(ctx, b);\n",
"""        await handler(ctx, b);
        /* 0953-maskout */ if ((ctx.clinic.settings as any).maskPhones && /^v8_(msgs|chats|chat|msg_log|reviews|enq_list|enq)$/.test(name)) await maskOut(q, u.clinic_id, res);
"""),
]
, '0953-tok')
p = R + '/src/api/desk.ts'; s = open(p).read()
if '0953-helpers' not in s:
  i = s.index('\n', s.rindex('\nimport ') + 1) + 1
  s = s[:i] + """/* 0953-helpers */ import { createHmac as _hm } from 'node:crypto';
const tokHash = (clinic: string, phone: string) => _hm('sha256', (process.env.SESSION_SECRET || 'okaybridge-mask') + ':' + clinic).update(String(phone).replace(/\\D/g, '').slice(-10)).digest('hex').slice(0, 8);
async function maskOut(q: any, clinic: string, res: any) {
  const wa = new Set((await q.query('SELECT phone FROM wa_contacts WHERE clinic_id = $1', [clinic])).map((r: any) => String(r.phone).replace(/\\D/g, '').slice(-10)));
  const mk = (d: string) => d.slice(0, 2) + '••• ••' + d.slice(7) + '#' + tokHash(clinic, d);
  const walk = (o: any): any => { if (Array.isArray(o)) return o.map(walk); if (o && typeof o === 'object') { for (const k of Object.keys(o)) o[k] = walk(o[k]); return o; }
    if (typeof o === 'string' && /^\\+?\\d{10,12}$/.test(o)) { const d = o.replace(/\\D/g, '').slice(-10); if (wa.has(d)) return mk(d); } return o; };
  for (const k of Object.keys(res)) if (!['ok', 'error', 'v8'].includes(k)) res[k] = walk(res[k]);
}
""" + s[i:]
  open(p, 'w').write(s); print('desk.ts helpers added')

# ---- msgs.ts: hidden chats + delete actions
patch('src/domain/msgs.ts', [
("    const list = [...phones.values()];\n    const ph = list.map(x => x.phone);",
"""    /* 0953-hide */ const hid = await ctx.q.query<any>('SELECT phone, before FROM chat_hidden WHERE clinic_id = $1', [C]).catch(() => [] as any[]);
    const cut = (ph: string) => { const t = hid.filter((h: any) => h.phone === ph || h.phone === '*').map((h: any) => new Date(h.before).getTime()); return t.length ? Math.max(...t) : 0; };
    const list = [...phones.values()].filter(x => new Date(x.at).getTime() > cut(x.phone));
    const ph = list.map(x => x.phone);"""),
("    ctx.res.chat = { phone: ph, name: w?.name || '', items, minsLeft: left, optout: !!w?.optout };",
"""    const hid = await ctx.q.query<any>(`SELECT before FROM chat_hidden WHERE clinic_id = $1 AND phone IN ($2, '*')`, [C, ph]).catch(() => [] as any[]); const cutAt = hid.length ? Math.max(...hid.map((h: any) => new Date(h.before).getTime())) : 0;
    ctx.res.chat = { phone: ph, name: w?.name || '', items: items.filter((x: any) => new Date(x.at).getTime() > cutAt), minsLeft: left, optout: !!w?.optout };"""),
("  /** Reply from the clinic's number (inside the 24-hour window). */",
"""  /** Owner: delete one chat (hidden for the whole clinic from now back; kept on the server for the monthly count and support). */
  async v8_chat_delete(ctx, b) {
    if (ctx.role !== 'owner') fail('Only the owner can delete chats.'); const ph = P(b.phone); if (ph.length < 12) fail('Pick a chat.');
    await ctx.q.query(`INSERT INTO chat_hidden (clinic_id, phone, before, by_user) VALUES ($1,$2,now(),$3) ON CONFLICT (clinic_id, phone) DO UPDATE SET before = now(), by_user = $3`, [ctx.clinic.id, ph, ctx.by]);
    await ctx.q.query('UPDATE wa_contacts SET seen_at = now() WHERE clinic_id = $1 AND phone = $2', [ctx.clinic.id, ph]);
    await audit(ctx, 'Deleted a WhatsApp chat', ph.slice(0, 4) + '•••' + ph.slice(-3), 'msgs');
  },
  /** Owner: delete every chat. */
  async v8_chats_delete_all(ctx) {
    if (ctx.role !== 'owner') fail('Only the owner can delete chats.');
    await ctx.q.query(`INSERT INTO chat_hidden (clinic_id, phone, before, by_user) VALUES ($1,'*',now(),$2) ON CONFLICT (clinic_id, phone) DO UPDATE SET before = now(), by_user = $2`, [ctx.clinic.id, ctx.by]);
    await ctx.q.query('UPDATE wa_contacts SET seen_at = now() WHERE clinic_id = $1', [ctx.clinic.id]);
    await audit(ctx, 'Deleted all WhatsApp chats', '', 'msgs');
  },
  /** Reply from the clinic's number (inside the 24-hour window). */"""),
("  v8_msgs: 'front', v8_chats: 'front',", "  v8_chat_delete: 'front', v8_chats_delete_all: 'front', v8_msgs: 'front', v8_chats: 'front',"),
], '0953-hide')
