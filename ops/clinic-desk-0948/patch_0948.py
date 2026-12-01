"""Clinic Desk 0.9.48 (1 Dec 2026): WhatsApp front desk v2 — welcome card, services/doctor cards, live booking form, confirmed card + location + PDF.
Usage: python3 patch_0948.py /opt/clinicdesk/app   (waflow.ts must already be in src/domain/)"""
import sys, os, shutil
root = sys.argv[1]
S = os.path.join(root, 'src/server.ts'); M = os.path.join(root, 'src/domain/msgs.ts')
assert os.path.exists(os.path.join(root, 'src/domain/waflow.ts')), 'waflow.ts missing'
for f in (S, M):
    if not os.path.exists(f + '.bak-0.9.48'): shutil.copy(f, f + '.bak-0.9.48')

sv = open(S, encoding='utf8').read()
if 'waflow.ts' not in sv:
    old = "      for (const m of v.messages || []) await inbound(db, phoneFull(m.from), name, m.text?.body || m.interactive?.button_reply?.title || m.button?.text || m.type, m.interactive?.button_reply?.id || m.button?.payload || '', cid);"
    assert old in sv, 'wa inbound line not found'
    new = """      for (const m of v.messages || []) { const nfm = m.interactive?.type === 'nfm_reply' ? String(m.interactive.nfm_reply?.response_json || '') : ''; // 0.9.48: booking form sent back
        await inbound(db, phoneFull(m.from), name, nfm ? 'Booking form sent' : (m.text?.body || m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || m.button?.text || m.type), nfm ? 'nfm:' + nfm : (m.interactive?.button_reply?.id || m.interactive?.list_reply?.id || m.button?.payload || ''), cid); }"""
    sv = sv.replace(old, new, 1)
    old2 = "    const done = await msgInbound(db, c.id, phone, name, text, btn)"
    assert old2 in sv, 'msgInbound call not found'
    sv = sv.replace(old2, """    if (/^(nfm:|wf_)/.test(btn)) { const { frontDesk } = await import('./domain/waflow.ts'); if (await frontDesk(db, c.id, phone, name, btn).catch(e => { console.error('front desk', e); return false; })) continue; } // 0.9.48
""" + old2, 1)
    old3 = "  app.get('/book', async (_r: any, reply: any) =>"
    assert old3 in sv, 'book route not found'
    sv = sv.replace(old3, """  // 0.9.48: the WhatsApp booking form's live endpoint (encrypted by WhatsApp) and the appointment PDF
  app.post('/wa-flow', { bodyLimit: 200_000 }, async (req: any, reply: any) => { const { flowEndpoint } = await import('./domain/waflow.ts'); const r = await flowEndpoint(db, req.body || {}); return reply.code(r.status).type('text/plain').send(r.text); });
  app.get('/wa-flow-pub', async (_r: any, reply: any) => { const { flowPublicKey } = await import('./domain/waflow.ts'); const k = flowPublicKey(); return k ? reply.type('text/plain').send(k) : reply.code(404).send('no key'); });
  app.get('/wa-doc/:f', async (req: any, reply: any) => { const { apptPdf } = await import('./domain/waflow.ts'); const b = await apptPdf(db, String(req.params.f || '')).catch(() => null); return b ? reply.type('application/pdf').header('cache-control', 'no-store').send(b) : reply.code(404).send('Not found'); });
""" + old3, 1)
    open(S, 'w', encoding='utf8').write(sv)

ms = open(M, encoding='utf8').read()
if 'waflow.ts' not in ms:
    old = "  if (!HELLO.test(t) && btn !== 'book') return false;"
    assert old in ms, 'helloReply guard not found'
    ms = ms.replace(old, old + "\n  if (await (await import('./waflow.ts')).welcome(db, clinicId, phone, name).catch(e => { console.error('welcome', e); return false; })) return true; // 0.9.48: new front desk when this number is switched on", 1)
    open(M, 'w', encoding='utf8').write(ms)
print('PATCH-0948-OK')
