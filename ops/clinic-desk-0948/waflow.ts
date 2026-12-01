/**
 * 1 Dec 2026 · WhatsApp front desk v2 (approved by Alok, reel-style).
 * "Hi" → welcome card (photo + 3 buttons) → services swipe cards / doctor cards / booking form (WhatsApp Flow).
 * The form talks to Clinic Desk live (encrypted endpoint /wa-flow): real doctors, real 15-minute free times for any date,
 * and a booking box picture made fresh for each patient. Confirm → booked in Clinic Desk → confirmed card + location + PDF + thank-you.
 *
 * Settings live outside the database so nothing in a clinic changes until a number is switched on:
 *   /etc/clinicdesk-flow.json  { "<phone number id>": { "id": "<flow id>", "mode": "published"|"draft", "media": {...}, "geo": [lat, lng] } }
 *   /etc/clinicdesk-flow.pem   the form's private key (its public key is uploaded to WhatsApp)
 */
import { createPrivateKey, privateDecrypt, constants, createDecipheriv, createCipheriv, createHmac } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { DateTime } from 'luxon';
import type { Db } from '../db/index.ts';
import { clip, phoneFull, phone10, today, minuteOf, now, TZ } from '../lib/util.ts';
import { textTo, type Msg } from '../whatsapp/messages.ts';
import { queueOutbox } from '../whatsapp/outbox.ts';
import { waCfg } from '../whatsapp/connect.ts';
import { loadClinic } from './core.ts';
import { bookCfg, remindCfg } from './pa.ts';
import { holidayOn } from './masters.ts';

const CFG_FILE = process.env.CD_FLOW_FILE || '/etc/clinicdesk-flow.json';
const KEY_FILE = process.env.CD_FLOW_KEY || '/etc/clinicdesk-flow.pem';
const WKD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const toMin = (t: string) => { const [h, m] = String(t || '').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const fmtMin = (m: number) => DateTime.fromObject({ hour: Math.floor(m / 60), minute: m % 60 }).toFormat('h:mm a');
const parseTime = (t: string) => { const d = DateTime.fromFormat(String(t || '').trim().toUpperCase(), 'h:mm a'); return d.isValid ? d.hour * 60 + d.minute : -1; };
const one = (v: any) => String(Array.isArray(v) ? (v[0] ?? '') : (v ?? '')).trim();
const SECRET = () => process.env.CD_FLOW_SECRET || process.env.SESSION_SECRET || 'okaybridge-flow';
const BASE = () => (process.env.PUBLIC_URL || 'https://clinic.okaybridge.com').replace(/\/$/, '');

/* ---------------- settings ---------------- */
type FCfg = { id: string; mode?: string; media?: any; geo?: [number, number]; lang?: string };
let CFG: Record<string, FCfg> | null = null; let CFG_AT = 0;
function allCfg(): Record<string, FCfg> {
  if (CFG && Date.now() - CFG_AT < 30_000) return CFG;
  try { CFG = existsSync(CFG_FILE) ? JSON.parse(readFileSync(CFG_FILE, 'utf8')) : {}; } catch (e) { console.error('waflow cfg', e); CFG = {}; }
  CFG_AT = Date.now(); return CFG!;
}
const PUB = new Map<string, { ok: boolean; at: number }>();
/** "auto" mode: draft until the form is published on WhatsApp, then normal (checked every 10 minutes). */
async function published(flowId: string, token: string) {
  const h = PUB.get(flowId); if (h && Date.now() - h.at < 600_000) return h.ok;
  let ok = false; try { const r = await fetch(`https://graph.facebook.com/v21.0/${flowId}?fields=status`, { headers: { authorization: `Bearer ${token}` } }); const j: any = await r.json(); ok = j?.status === 'PUBLISHED'; } catch { ok = !!h?.ok; }
  PUB.set(flowId, { ok, at: Date.now() }); return ok;
}
async function cfgOf(db: Db, clinicId: string) {
  const w = await waCfg(db, clinicId); const c = allCfg()[String(w.phoneId || '')]; if (!c || !c.id) return null;
  const mode = c.mode === 'auto' || !c.mode ? ((await published(c.id, w.token)) ? 'published' : 'draft') : c.mode;
  return { ...c, mode, phoneId: String(w.phoneId) };
}
export async function flowOn(db: Db, clinicId: string) { return !!(await cfgOf(db, clinicId)); }
const media = (c: FCfg | null, k: string) => { const m = c?.media || {}; const v = m[k]; return v ? (/^https?:/.test(v) ? v : (m.base || '') + v) : ''; };
const mediaMap = (c: FCfg | null, k: string, name: string) => { const m = c?.media || {}; const v = (m[k] || {})[name] || (m[k] || {})['*']; return v ? (/^https?:/.test(v) ? v : (m.base || '') + v) : ''; };

const B64 = new Map<string, string>();
async function b64(url: string) {
  if (!url) return ''; const hit = B64.get(url); if (hit) return hit;
  try { const r = await fetch(url, { signal: AbortSignal.timeout(3500) }); if (!r.ok) return ''; const s = Buffer.from(await r.arrayBuffer()).toString('base64'); B64.set(url, s); return s; } catch { return ''; }
}
/** Load every picture the form uses once, in the background, so no form step waits for GitHub. */
let warmAt = 0;
function warm(c: FCfg | null) {
  if (!c || Date.now() - warmAt < 10 * 60_000) return; warmAt = Date.now(); const m: any = c.media || {}; const base = m.base || '';
  const urls = [m.icon_branch, m.icon_default, 'ic_general.png', 'ic_dental.png', 'ic_skin.png', 'ic_child.png', ...Object.values(m.avatar || {}), ...Object.values(m.icon || {})]
    .filter(Boolean).map((v: any) => /^https?:/.test(v) ? v : base + v);
  Promise.all(urls.map(u => b64(u))).catch(() => null);
}

/* ---------------- clinic facts ---------------- */
async function facts(db: Db, clinicId: string) {
  const L: any = await loadClinic(db, clinicId); const s: any = L.clinic.settings; const B = bookCfg(s);
  const docs = (L.doctors || []).filter((d: any) => B.docs[d.id] !== false);
  const branches = (L.branches || []).filter((b: any) => b.active !== false);
  return { L, s, B, docs, branches };
}
const areaOf = (b: any) => { const parts = String(b?.address || '').split(',').map(x => x.trim()).filter(Boolean); const p = parts.find(x => !/\d/.test(x)) || parts[0] || b?.name || ''; return clip(p, 40); };
const brTitle = (b: any, L: any) => { const n = String(b?.name || '').trim(); return clip(!n || /^(main|main branch|head office)$/i.test(n) ? (areaOf(b) || L.clinic.name) : n, 30); };
const brAddr = (b: any) => clip(String(b?.address || '').replace(/\s*,\s*/g, ', ').replace(/,\s*$/, ''), 120);
const placeOf = (L: any, b: any) => [L.clinic.name, b ? brTitle(b, L) : ''].filter(Boolean).join(', ');
function weekOf(L: any, d: any) {
  const s: any = L.clinic.settings;
  return d.week && Object.keys(d.week).length && L.doctors.findIndex((x: any) => x.id === d.id) > 0 ? d.week : Object.fromEntries(WKD.map(k => [k, (s.hours?.[k] || []).map((h: string) => String(h).split('-'))]));
}
/** Free 15-minute starts for one doctor on one day (past times and booked times left out). */
async function freeSlots(db: Db, L: any, d: any, day: string, step = 15) {
  const s: any = L.clinic.settings;
  if (holidayOn(s, day, d.id)) return [];
  const lv = await db.one<any>('SELECT 1 FROM leaves WHERE clinic_id = $1 AND (doctor_id = $2 OR doctor_id IS NULL) AND day = $3', [L.clinic.id, d.id, day]).catch(() => null);
  if (lv) return [];
  const sh = (weekOf(L, d)[WKD[DateTime.fromISO(day).weekday % 7]] || []).map((x: any) => [toMin(x[0]), toMin(x[1])]);
  if (!sh.length) return [];
  const taken = await db.query<any>(`SELECT minute, duration FROM appointments WHERE clinic_id = $1 AND doctor_id = $2 AND day = $3 AND status IN ('booked','arrived')`, [L.clinic.id, d.id, day]);
  const isToday = day === today(); const nowM = minuteOf(); const out: number[] = [];
  for (const [a, b] of sh) for (let m = a; m + step <= b; m += step) {
    if (isToday && m < nowM + 30) continue;
    if (taken.some((t: any) => m < Number(t.minute) + Number(t.duration || 30) && Number(t.minute) < m + step)) continue;
    out.push(m);
  }
  return out;
}
const SVC_CARD: Record<string, { img: string; line: string; items: string; btn: string }> = {
  'General check-up': { img: 'svc1.jpg', line: 'Everyday care for the whole family', items: 'Check-ups · Fever · BP · Sugar', btn: 'Book check-up' },
  'Dental care': { img: 'svc2.jpg', line: 'Healthy teeth and gums', items: 'Tooth pain · Cleaning · Fillings', btn: 'Book dental' },
  'Skin & Hair': { img: 'svc3.jpg', line: 'Skin and hair, treated with care', items: 'Acne · Pigmentation · Hair loss', btn: 'Book skin & hair' },
  'Child care': { img: 'svc4.jpg', line: 'Care for babies and kids', items: 'Vaccines · Fever · Growth checks', btn: 'Book child care' },
};
const SVC_OF: [RegExp, string][] = [[/dent|oral|endodont|orthodont/i, 'Dental care'], [/derma|skin|hair|cosmet|trich/i, 'Skin & Hair'], [/paed|pediat|child|neonat/i, 'Child care'], [/gyn|obst|women/i, 'Women\'s health'], [/ortho(?!dont)|bone|joint/i, 'Bones & Joints'], [/ent\b|ear|nose|throat/i, 'Ear, Nose & Throat'], [/eye|ophthal/i, 'Eye care'], [/cardio|heart/i, 'Heart care'], [/physio/i, 'Physiotherapy'], [/general|physician|family|medicine|gp\b|mbbs/i, 'General check-up']];
/** The service a doctor offers on the form (from their speciality). */
const svcOf = (d: any) => { const sp = String(d?.speciality || d?.dept || '').trim(); const hit = SVC_OF.find(([r]) => r.test(sp)); return hit ? hit[1] : (sp ? clip(sp, 30) : 'Consultation'); };
const docBranch = (d: any, branches: any[]) => d.branch_id || branches[0]?.id;
const dayLabel = (day: string) => { const t = today(); const tm = DateTime.fromISO(t).plus({ days: 1 }).toISODate(); return day === t ? 'Today' : day === tm ? 'Tomorrow' : DateTime.fromISO(day).toFormat('ccc d LLL'); };
const dayLong = (day: string) => DateTime.fromISO(day).toFormat('cccc, d LLLL');
const HDAY = ['Ravivaar', 'Somvaar', 'Mangalvaar', 'Budhvaar', 'Guruvaar', 'Shukravaar', 'Shanivaar'];
const HMON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const hiDayLong = (day: string) => { const d = DateTime.fromISO(day); return `${HDAY[d.weekday % 7]}, ${d.day} ${HMON[d.month - 1]}`; };
const hiDayShort = (day: string) => { const l = dayLabel(day); return l === 'Today' ? 'aaj' : l === 'Tomorrow' ? 'kal' : HDAY[DateTime.fromISO(day).weekday % 7] + ' ko'; };
const hiTime = (m: number) => { const part = m < 720 ? 'subah' : m < 960 ? 'dopahar' : m < 1200 ? 'shaam' : 'raat'; const h = Math.floor(m / 60) % 12 || 12; return `${part} ${h}:${String(m % 60).padStart(2, '0')} baje`; };
const feeOf = (L: any, d: any) => Number(d?.fees?.new || L.clinic.settings.fee || 0);

/* ---------------- messages (wording approved 1 Dec 2026) ---------------- */
const first = (n: string) => clip(String(n || '').trim().split(/\s+/)[0] || '', 20);
const ji = (n: string, en: boolean) => first(n) ? (en ? first(n) : first(n) + ' ji') : '';
async function langFor(db: Db, clinicId: string, phone: string, s: any) {
  const r = await db.one<any>('SELECT lang FROM wa_contacts WHERE clinic_id = $1 AND phone = $2', [clinicId, phone]).catch(() => null);
  const c = await cfgOf(db, clinicId); // the number's own language (approved: Hindi first) wins over the clinic default
  return (r?.lang || c?.lang || s.defaultLang) === 'en';
}
export const T = {
  welcome: (en: boolean, n: string, c: string) => en
    ? `Hello ${ji(n, true) || 'there'} 🙏\n\nThank you for messaging *${c}*.\nHow may we help you today?`
    : `Namaste ${ji(n, false) || 'ji'} 🙏\n\n*${c}* ko message karne ke liye aapka shukriya.\nBataiye, hum aapki kya seva kar sakte hain?`,
  welcomeBtns: (_en: boolean): [string, string][] => [['wf_book', 'Appointment'], ['wf_svc', 'Services'], ['wf_docs', 'Doctors']],
  bookBody: (en: boolean, line = '') => (en ? '📅 *Book an appointment*' : '📅 *Appointment book karein*') + (line ? '\n' + line : ''),
  bookFoot: (en: boolean) => en ? 'Your details are used only for this booking.' : 'Aapki jaankari sirf is booking ke liye use hogi.',
  bookCta: (_en: boolean) => 'Book',
  svcIntro: (en: boolean) => en ? '🩺 *Services and fees*\nSwipe to see what we offer 👉' : '🩺 *Hamari services aur fees*\nSwipe karke dekhiye 👉',
  bookThis: (_en: boolean) => 'Book',
  confirmed: (en: boolean, a: any) => en
    ? `✅ *${a.name}, your appointment is confirmed.*\n\nPlease reach the clinic 10 minutes before your time. Your appointment details are below:\n\n👩‍⚕️ Doctor: *${a.doc}*${a.spec ? ` (${a.spec})` : ''}\n📅 Day: *${a.dayLong}*\n🕙 Time: *${a.time}*\n🎫 Token: *${a.token}*`
    : `✅ *${a.name} ji, aapka appointment confirm ho gaya hai.*\n\nKripya apne samay se 10 minute pehle clinic pahunchein. Aapke appointment ki jaankari neeche di gayi hai:\n\n👩‍⚕️ Doctor: *${a.doc}*${a.spec ? ` (${a.spec})` : ''}\n📅 Din: *${a.dayLong}*\n🕙 Samay: *${a.time}*\n🎫 Token: *${a.token}*`,
  thanks: (en: boolean, a: any) => en ? `Thank you, ${a.name}.\nPlease reach on time, before ${a.time} on ${a.dayShort}.` : `Aapka dhanyavaad, ${a.name} ji.\nKripya ${a.dayShort} ${a.time} se pehle, samay par pahunchiyega.`,
  sorry: (en: boolean, why: string) => en ? `😕 Sorry, ${why}\n\nPlease pick another time.` : `😕 Maaf kijiye, ${why}\n\nKripya koi doosra samay chuniye.`,
};

/* ---------------- outgoing builders ---------------- */
const btnMsg = (to: string, body: string, btns: [string, string][], header?: string, footer = ''): Msg => ({
  messaging_product: 'whatsapp', to, type: 'interactive',
  interactive: { type: 'button', ...(header ? { header: { type: 'image', image: { link: header } } } : {}), body: { text: body.slice(0, 1024) }, ...(footer ? { footer: { text: footer.slice(0, 60) } } : {}),
    action: { buttons: btns.slice(0, 3).map(b => ({ type: 'reply', reply: { id: b[0], title: b[1].slice(0, 20) } })) } },
});

/** Data the form's first screen needs (services, branches, dates). */
async function firstData(db: Db, clinicId: string, phone: string, name: string, c: FCfg, docId = '', svc = '') {
  const { L, s, B, branches: allBr } = await facts(db, clinicId);
  const { docs: allDocs } = await facts(db, clinicId); const pick = docId ? allDocs.find((d: any) => d.id === docId) : null; const docs = pick ? [pick] : svc ? allDocs.filter((d: any) => svcOf(d) === svc) : allDocs;
  const branches = pick ? allBr.filter((b: any) => b.id === docBranch(pick, allBr)) : svc && docs.length ? allBr.filter((b: any) => docs.some((d: any) => docBranch(d, allBr) === b.id)) : allBr;
  const bySvc = new Map<string, { n: string; p: number; who: string[] }>();
  for (const d of docs) { const k = svcOf(d); const e = bySvc.get(k) || { n: k, p: 0, who: [] }; const f = Number(d.fees?.new || 0); if (f && (!e.p || f < e.p)) e.p = f; e.who.push(d.name); bySvc.set(k, e); }
  const tr = bySvc.size >= 2 || pick || svc || new Set(allDocs.map(svcOf)).size >= 2 ? [...bySvc.values()] : (s.treatments || []).filter((t: any) => !t.off && !['Product', 'Investigation', 'Registration'].includes(t.type)).slice(0, 10);
  const services = [] as any[];
  for (const t of (tr.length ? tr : [{ n: 'Consultation', p: s.fee || 0 }]) as any[]) {
    const kind = /dent|tooth|teeth|root canal|scaling|braces/i.test(t.n) ? 'ic_dental.png' : /skin|hair|acne|laser|peel|facial|derma|prp|pigment|glow/i.test(t.n) ? 'ic_skin.png' : /child|baby|kid|vaccin|paed|pediat/i.test(t.n) ? 'ic_child.png' : 'ic_general.png';
    const ic = await b64(mediaMap(c, 'icon', t.n) || ((c.media || {}).base ? (c.media.base + kind) : media(c, 'icon_default')));
    services.push({ id: clip(t.n, 80), title: clip(t.n, 30), description: clip([mediaMap(c, 'about', t.n) || (t.who ? t.who.slice(0, 2).join(', ') : ''), t.p ? `From ₹${t.p}` : ''].filter(Boolean).join(' · '), 300), ...(ic ? { image: ic } : {}) });
  }
  const bic = await b64(media(c, 'icon_branch'));
  const brs = (branches.length ? branches : [{ id: 'main', name: L.clinic.name, address: '' }]).slice(0, 10).map((b: any) => ({ id: b.id, title: brTitle(b, L), description: brAddr(b) || areaOf(b) || L.clinic.name, ...(bic ? { image: bic } : {}) }));
  const t = today(); const max = DateTime.fromISO(t).plus({ days: Math.max(7, Math.min(60, Number(B.days) || 30)) }).toISODate()!;
  const off: string[] = [];
  return { services, branches: brs, bsel: brs[0].id, area: brTitle(branches[0] || {}, L), mindate: t, maxdate: max, offdays: off, pname: clip(name || '', 40) };
}
const sign = (s: string) => createHmac('sha256', SECRET()).update(s).digest('base64url').slice(0, 16);
const token = (clinicId: string, phone: string, d = '', sv = '') => { const body = Buffer.from(JSON.stringify({ c: clinicId, p: phone, t: Date.now(), ...(d ? { d } : {}), ...(sv ? { s: sv } : {}) })).toString('base64url'); return body + '.' + sign(body); };
function untoken(tok: string): { c: string; p: string; d?: string; s?: string } | null {
  const [body, sig] = String(tok || '').split('.'); if (!body || sig !== sign(body)) return null;
  try { const j = JSON.parse(Buffer.from(body, 'base64url').toString()); return { c: j.c, p: j.p, d: j.d || '', s: j.s || '' }; } catch { return null; }
}
export async function formMsg(db: Db, clinicId: string, phone: string, name: string, en: boolean, docId = '', svc = ''): Promise<Msg | null> {
  const c = await cfgOf(db, clinicId); if (!c) return null;
  const data = await firstData(db, clinicId, phone, name, c, docId, svc);
  const { docs, branches } = await facts(db, clinicId); const kinds = new Set(docs.map(svcOf)).size;
  const one = docId ? docs.find((d: any) => d.id === docId) : null;
  const line = one ? String(one.speciality || one.dept || '') : [kinds > 1 ? `${kinds} ${en ? 'specialities' : 'specialities'}` : '', docs.length > 1 ? `${docs.length} doctors` : '', branches.length > 1 ? `${branches.length} ${en ? 'branches' : 'branches'}` : ''].filter(Boolean).join(' · ');
  const img = media(c, 'book') || ((c.media || {}).base ? c.media.base + 'fb_b4_private.jpg' : '');
  return { messaging_product: 'whatsapp', to: phone, type: 'interactive', interactive: { type: 'flow', ...(img ? { header: { type: 'image', image: { link: img } } } : {}), body: { text: svc && !one ? `📅 *${svc}*\n${en ? 'Choose your branch, doctor and time.' : 'Branch, doctor aur samay chuniye.'}` : one ? (en ? `📅 *Book with ${one.name}*\n${line}` : `📅 *${one.name} ke saath appointment*\n${line}`) : T.bookBody(en, line) }, footer: { text: T.bookFoot(en) },
    action: { name: 'flow', parameters: { flow_message_version: '3', flow_id: c.id, flow_cta: T.bookCta(en), ...(c.mode === 'draft' ? { mode: 'draft' } : {}), flow_token: token(clinicId, phone, one ? one.id : '', svc), flow_action: 'navigate', flow_action_payload: { screen: 'SERVICE', data } } } } } as any;
}

/** "Hi" → the welcome card. Returns false when this clinic's number is not switched to the new front desk. */
export async function welcome(db: Db, clinicId: string, phone: string, name: string): Promise<boolean> {
  const c = await cfgOf(db, clinicId); if (!c) return false; warm(c);
  const { L, s } = await facts(db, clinicId); const en = await langFor(db, clinicId, phone, s);
  await queueOutbox(db, clinicId, [btnMsg(phone, T.welcome(en, name, L.clinic.name), T.welcomeBtns(en), media(c, 'welcome') || undefined, en ? 'Looking for something else? Just type it here.' : 'Kuch aur poochna hai? Yahin likh dijiye.')]);
  return true;
}

/** Button taps and form replies. Returns true when handled here. */
export async function frontDesk(db: Db, clinicId: string, phone: string, name: string, btn: string): Promise<boolean> {
  const c = await cfgOf(db, clinicId); if (!c) return false;
  const { L, s, docs, branches } = await facts(db, clinicId); const en = await langFor(db, clinicId, phone, s);
  if (btn.startsWith('wf_bs:')) { const m = await formMsg(db, clinicId, phone, name, en, '', btn.slice(6)); if (m) await queueOutbox(db, clinicId, [m]); return true; }
  if (btn === 'wf_book' || btn.startsWith('wf_bk:') || btn.startsWith('wf_bd:')) { const m = await formMsg(db, clinicId, phone, name, en, btn.startsWith('wf_bd:') ? btn.slice(6) : ''); if (m) await queueOutbox(db, clinicId, [m]); return true; }
  if (btn === 'wf_svc') {
    const by = new Map<string, number>();
    for (const d of docs) { const k = svcOf(d); const f = feeOf(L, d); if (!by.has(k) || (f && f < (by.get(k) || 1e9))) by.set(k, f || by.get(k) || 0); }
    const base = (c.media || {}).base || '';
    const cards = [...by.entries()].filter(([k]) => SVC_CARD[k] || mediaMap(c, 'photo', k)).slice(0, 10).map(([k, f], i) => { const sc = SVC_CARD[k] || { img: '', line: mediaMap(c, 'about', k), items: '', btn: 'Book' };
      return { card_index: i, type: 'button', header: { type: 'image', image: { link: mediaMap(c, 'photo', k) || base + sc.img } },
        body: { text: clip([`*${k}*`, sc.line, sc.items, f ? `*From ₹${f}*` : ''].filter(Boolean).join('\n'), 160) },
        action: { buttons: [{ type: 'quick_reply', quick_reply: { id: 'wf_bs:' + k, title: clip(sc.btn, 20) } }] } }; });
    if (cards.length >= 2) await queueOutbox(db, clinicId, [{ messaging_product: 'whatsapp', to: phone, type: 'interactive', interactive: { type: 'carousel', body: { text: en ? '🩺 *Services and fees*\nSwipe to see what we offer 👉' : '🩺 *Services aur fees*\nSwipe karke dekhiye 👉' }, action: { cards } } } as any]);
    else { const m = await formMsg(db, clinicId, phone, name, en); if (m) await queueOutbox(db, clinicId, [m]); }
    return true;
  }
  if (btn === 'wf_docs') {
    const brs = (L.branches || []).filter((b: any) => b.active !== false);
    const list = [...docs].sort((a: any, b: any) => brs.findIndex((x: any) => x.id === docBranch(a, brs)) - brs.findIndex((x: any) => x.id === docBranch(b, brs))).filter((d: any) => mediaMap(c, 'photo_doc', d.name)).slice(0, 10);
    const cards: any[] = [];
    for (const d of list) {
      let next = '';
      for (let k = 0; k < 14 && !next; k++) { const day = DateTime.fromISO(today()).plus({ days: k }).toISODate()!; const f = await freeSlots(db, L, d, day); if (f.length) next = `${dayLabel(day)}, ${fmtMin(f[0])}`; }
      const yrs = d.info?.exp || (String(d.profile || '').match(/(\d+)\+?\s*(?:years|yrs)/i) || [])[1];
      const parts = String(d.profile || '').replace(/^\s*\d+\+?\s*(?:years|yrs)\.?\s*/i, '').split(/\.\s*/).map(x => x.trim()).filter(Boolean);
      const langs = parts.find(x => /^(hindi|english|marathi|punjabi|urdu|bengali|gujarati|tamil|telugu|malayalam|kannada)\b/i.test(x)) || d.info?.lang || '';
      const items = (parts.find(x => x !== langs) || '').split(/,\s*|\s+and\s+/).filter(Boolean); let what = '';
      for (const it of items) { const nx = what ? what + ', ' + it : it; if (nx.length > 34) break; what = nx; }
      const fee = feeOf(L, d); const br = brs.find((b: any) => b.id === docBranch(d, brs));
      const body = [`*${d.name}*`, [d.speciality || d.dept, yrs ? `${yrs}+ years` : ''].filter(Boolean).join(' · '), d.degree || '', langs, next ? `*Next: ${next}${fee ? ' · ₹' + fee : ''}*` : ''].filter(Boolean).join('\n');
      const nm = String(d.name).replace(/^Dr\.?\s*/i, '').split(' ')[0];
      cards.push({ card_index: cards.length, type: 'button', header: { type: 'image', image: { link: mediaMap(c, 'photo_doc', d.name) } }, body: { text: clip(body, 160) },
        action: { buttons: [{ type: 'quick_reply', quick_reply: { id: 'wf_bd:' + d.id, title: clip(`Book Dr. ${nm}`, 20) } }] } });
    }
    if (cards.length >= 2) await queueOutbox(db, clinicId, [{ messaging_product: 'whatsapp', to: phone, type: 'interactive', interactive: { type: 'carousel', body: { text: en ? '*Our doctors*\nSwipe to meet the team, then tap Book.' : '*Hamare doctors*\nSwipe karke doctors dekhiye, phir Book dabaiye.' }, action: { cards } } } as any]);
    else if (cards.length === 1) { const k = cards[0]; await queueOutbox(db, clinicId, [btnMsg(phone, k.body.text, [[k.action.buttons[0].quick_reply.id, k.action.buttons[0].quick_reply.title]], k.header.image.link)]); }
    return true;
  }
  if (btn.startsWith('wf_rc:')) {
    const id = btn.slice(6); const v = await apptView(db, clinicId, id); if (!v || v.a.phone !== phone) return true;
    const pdf = `${BASE()}/wa-doc/${v.a.id}.${sign(clinicId + ':' + v.a.id)}.pdf`;
    await queueOutbox(db, clinicId, [{ messaging_product: 'whatsapp', to: phone, type: 'document', document: { link: pdf, filename: `Appointment ${DateTime.fromISO(v.day).toFormat('d LLL')} - ${v.L.clinic.name}.pdf`, caption: en ? '🧾 Your appointment receipt' : '🧾 Aapke appointment ki receipt' } } as any]);
    return true;
  }
  if (btn === 'wf_ack') return true;
  if (btn === 'wf_team') {
    await db.query(`INSERT INTO calls (id, clinic_id, kind, phone, name, reason) VALUES ($1,$2,'cb',$3,$4,$5)`, ['c' + Math.random().toString(36).slice(2, 10), clinicId, phone, clip(name, 40), 'Asked to talk (WhatsApp)']).catch(() => null);
    await queueOutbox(db, clinicId, [textTo(phone, en ? 'Thank you. Someone from our team will call you soon.' : 'Dhanyavaad. Hamari team aapko jald hi call karegi.')]);
    return true;
  }
  if (btn.startsWith('nfm:')) { await formDone(db, clinicId, phone, name, btn.slice(4), c, en); return true; }
  return false;
}

/* ---------------- after Confirm ---------------- */
async function formDone(db: Db, clinicId: string, phone: string, waName: string, raw: string, c: FCfg, en: boolean) {
  let r: any = {}; try { r = JSON.parse(raw); r = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, one(v)])); } catch { return; }
  if (!r.doc || !r.time) return;
  const { L, docs, branches } = await facts(db, clinicId);
  const d = docs.find((x: any) => x.id === r.doc) || docs.find((x: any) => x.name === r.doc);
  const day = r.day === 'Today' ? today() : r.day === 'Tomorrow' ? DateTime.fromISO(today()).plus({ days: 1 }).toISODate()! : String(r.date || '').slice(0, 10);
  const min = parseTime(r.time);
  const name = clip(String(r.name || waName || '').trim(), 40) || 'Patient';
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(day) || min < 0) { await queueOutbox(db, clinicId, [textTo(phone, T.sorry(en, en ? 'we could not read that booking.' : 'yeh booking padh nahi paaye.'))]); return; }
  const { ACTIONS } = await import('./actions.ts');
  const notes = clip([r.sex, r.age ? r.age + ' yrs' : '', r.ptype, r.pay === 'insurance' ? 'Insurance / TPA' : r.pay === 'notsure' ? 'Payment: not sure' : 'Pay at clinic'].filter(Boolean).join(' · '), 200);
  let apptId = '';
  try {
    await db.tx(async (q: any) => {
      const L2: any = await loadClinic(q, clinicId, true, d.id);
      const ctx: any = { q, ...L2, user: { id: 'web', name: 'WhatsApp form', role: 'reception', phone: '' }, role: 'reception', staffRole: 'reception', isDoc: false, can: () => true, granted: false, by: 'WhatsApp form', day: today(), out: [], res: {}, appUrl: '' };
      await ACTIONS.v8_appt_add(ctx, { doc: d.id, date: day, time: min, dur: 15, vtype: r.ptype === 'Existing patient' ? '' : 'new', reason: clip([r.svc, r.reason].filter(Boolean).join(' · '), 80), notes, phone, name, src: 'WhatsApp form', tellDoc: remindCfg(L2.clinic.settings).tellDoc });
      const a = await q.one(`SELECT a.id FROM appointments a WHERE a.clinic_id = $1 AND a.doctor_id = $2 AND a.day = $3 AND a.minute = $4 AND a.status = 'booked' ORDER BY a.created_at DESC LIMIT 1`, [clinicId, d.id, day, min]);
      apptId = a?.id || '';
      await queueOutbox(q, clinicId, ctx.out.filter((m: any) => m.to !== phone)); // the patient gets our card below instead of the usual text
    });
  } catch (e: any) {
    const why = String(e?.message || '').replace(/^(CLASH|QUOTA):/, '').replace(/\s*\([^)]*\)/g, '').trim(); // never show another patient's name
    const tm = why.match(/(\d{1,2}:\d{2}\s?[AP]M).*?(?:next free|nearest free)[^0-9]*(\d{1,2}:\d{2}\s?[AP]M)/i);
    const msg = tm ? (en ? `${tm[1]} was just booked by someone else. The next free time is ${tm[2]}.` : `${tm[1]} ka samay abhi kisi aur ne book kar liya. Agla khaali samay ${tm[2]} hai.`)
      : /taken|booked|clash|full|not free/i.test(why) || !why ? (en ? 'that time was just booked by someone else.' : 'yeh samay abhi kisi aur ne book kar liya.') : (en ? why.charAt(0).toLowerCase() + why.slice(1) : 'yeh booking abhi nahi ho paayi.');
    await queueOutbox(db, clinicId, [textTo(phone, T.sorry(en, msg))]);
    const m = await formMsg(db, clinicId, phone, name, en); if (m) await queueOutbox(db, clinicId, [m]);
    return;
  }
  if (!apptId) return;
  await sendConfirmed(db, clinicId, apptId, en, c);
}

async function apptView(db: Db, clinicId: string, id: string) {
  const a = await db.one<any>(`SELECT a.*, p.name, p.phone, d.name AS dname, d.speciality AS dspec, d.prefix AS dprefix, d.branch_id, d.fees, d.room FROM appointments a JOIN patients p ON p.id = a.patient_id LEFT JOIN doctors d ON d.id = a.doctor_id WHERE a.clinic_id = $1 AND a.id = $2`, [clinicId, id]);
  if (!a) return null;
  const { L, branches } = await facts(db, clinicId);
  const day = String(a.day).slice(0, 10); const br = branches.find((b: any) => b.id === a.branch_id) || branches[0];
  // token = the slot's number in that doctor's day (10:00 → 1, 10:15 → 2 …): fixed, and in time order like a real OPD
  const dd = L.doctors.find((x: any) => x.id === a.doctor_id); let slotNo = 0;
  if (dd) { const sh = (weekOf(L, dd)[WKD[DateTime.fromISO(day).weekday % 7]] || []).map((x: any) => [toMin(x[0]), toMin(x[1])]); let n = 0;
    for (const [s0, s1] of sh) for (let m = s0; m + 15 <= s1; m += 15) { n++; if (m === Number(a.minute)) slotNo = n; } }
  const tk = slotNo ? { n: slotNo } : await db.one<any>(`SELECT count(*)::int AS n FROM appointments WHERE clinic_id = $1 AND doctor_id = $2 AND day = $3 AND status <> 'cancelled' AND minute <= $4`, [clinicId, a.doctor_id, day, a.minute]);
  return { a, L, br, day, token: Number(tk?.n || 1), time: fmtMin(Number(a.minute)), dayLong: dayLong(day), dayShort: dayLabel(day) === 'Today' ? 'today' : dayLabel(day) === 'Tomorrow' ? 'tomorrow' : DateTime.fromISO(day).toFormat('cccc'), place: placeOf(L, br), fee: Number(a.fee || a.fees?.new || L.clinic.settings.fee || 0) };
}

async function sendConfirmed(db: Db, clinicId: string, id: string, en: boolean, c: FCfg) {
  const v = await apptView(db, clinicId, id); if (!v) return;
  const { a, L, br } = v; const phone = a.phone;
  const m0 = Number(a.minute); const info = { name: first(a.name) || a.name, doc: a.dname, spec: a.dspec, dayLong: v.dayLong, dayShort: en ? v.dayShort : (v.dayShort === 'today' ? 'aaj' : v.dayShort === 'tomorrow' ? 'kal' : v.dayShort), time: v.time, token: (a.dprefix || '') + v.token, place: v.place };
  const msgs: Msg[] = [];
  msgs.push(btnMsg(phone, T.confirmed(en, info), en ? [['ac:' + a.id, 'Reschedule']] : [['ac:' + a.id, 'Samay badlein']], media(c, 'confirm') || undefined, L.clinic.name));
  const pdf = `${BASE()}/wa-doc/${a.id}.${sign(clinicId + ':' + a.id)}.pdf`;
  msgs.push({ messaging_product: 'whatsapp', to: phone, type: 'document', document: { link: pdf, filename: `Appointment ${DateTime.fromISO(v.day).toFormat('d LLL')} - ${L.clinic.name}.pdf`, caption: en ? '🧾 Your appointment receipt' : '🧾 Aapke appointment ki receipt' } } as any);
  const geo = (c as any).geoBr?.[br?.name] || (c as any).geoBr?.[br?.id] || c.geo; if (geo && geo.length === 2) msgs.push({ messaging_product: 'whatsapp', to: phone, type: 'location', location: { latitude: geo[0], longitude: geo[1], name: clip(placeOf(L, br), 60), address: clip(brAddr(br) || v.place, 200) } } as any);
  await queueOutbox(db, clinicId, msgs);
}

/* ---------------- the form's live endpoint (/wa-flow) ---------------- */
let KEY: any = null;
/** The form's PUBLIC key (safe to show) so it can be registered with WhatsApp. */
export function flowPublicKey() { const k = key(); if (!k) return ''; const { createPublicKey } = require_crypto(); return createPublicKey(k).export({ type: 'spki', format: 'pem' }).toString(); }
import * as nodeCrypto from 'node:crypto'; const require_crypto = () => nodeCrypto;
function key() { if (!KEY && existsSync(KEY_FILE)) KEY = createPrivateKey({ key: readFileSync(KEY_FILE, 'utf8'), passphrase: process.env.CD_FLOW_KEY_PASS || undefined }); return KEY; }
export async function flowEndpoint(db: Db, body: any): Promise<{ status: number; text: string }> {
  const k = key(); if (!k) return { status: 500, text: 'no key' };
  let aes: Buffer, iv: Buffer, req: any;
  try {
    aes = privateDecrypt({ key: k, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(body.encrypted_aes_key, 'base64'));
    iv = Buffer.from(body.initial_vector, 'base64');
    const enc = Buffer.from(body.encrypted_flow_data, 'base64'); const tag = enc.subarray(enc.length - 16); const data = enc.subarray(0, enc.length - 16);
    const dc = createDecipheriv('aes-128-gcm', aes, iv); dc.setAuthTag(tag); req = JSON.parse(Buffer.concat([dc.update(data), dc.final()]).toString('utf8'));
  } catch (e) { console.error('wa-flow decrypt', e); return { status: 421, text: 'decrypt failed' }; }
  let res: any;
  try { res = await flowStep(db, req); } catch (e) { console.error('wa-flow step', e); res = { screen: req.screen || 'WHEN', data: { error_message: 'Something went wrong. Please try again.' } }; }
  const fiv = Buffer.from(iv.map(b => ~b & 0xff)); const ci = createCipheriv('aes-128-gcm', aes, fiv);
  const out = Buffer.concat([ci.update(JSON.stringify(res), 'utf8'), ci.final(), ci.getAuthTag()]).toString('base64');
  return { status: 200, text: out };
}

async function flowStep(db: Db, req: any): Promise<any> {
  if (req.action === 'ping') return { data: { status: 'active' } };
  if (req.data?.error) return { data: { acknowledged: true } };
  const who = untoken(req.flow_token); if (!who) return { screen: req.screen || 'SERVICE', data: { error_message: 'This form has expired. Please send Hi to get a new one.' } };
  const clinicId = who.c; const c = await cfgOf(db, clinicId); warm(c);
  const x0 = req.data || {}; const x: any = Object.fromEntries(Object.entries(x0).map(([k, v]) => [k, one(v)])); const { L, docs, branches } = await facts(db, clinicId);
  const day = x.day === 'Today' ? today() : x.day === 'Tomorrow' ? DateTime.fromISO(today()).plus({ days: 1 }).toISODate()! : String(x.date || '').slice(0, 10);
  if (x.step === 'when') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { screen: 'WHEN', data: { error_message: 'Please pick a date.' } };
    const br = x.branch || branches[0]?.id; const kinds = new Set(docs.map(svcOf));
    if (who.d && docs.some((d: any) => d.id === who.d)) { const only = docs.filter((d: any) => d.id === who.d); docs.length = 0; docs.push(...only); }
    const forSvc = docs.filter((d: any) => kinds.size < 2 || !x.svc || !kinds.has(x.svc) || svcOf(d) === x.svc);
    const list = forSvc.filter((d: any) => !br || docBranch(d, branches) === br || branches.length <= 1);
    if (!list.length) { const at = [...new Set(forSvc.map((d: any) => docBranch(d, branches)))].map(id => branches.find((b: any) => b.id === id)).filter(Boolean).map((b: any) => brTitle(b, L));
      return { screen: 'WHEN', data: { error_message: at.length ? `${x.svc || 'This service'} is at ${at.join(' and ')}. Please pick ${at.length > 1 ? 'one of those branches' : 'that branch'}.` : 'No doctor sits at this branch yet. Please pick another branch.' } }; }
    const doctors: any[] = []; const all = new Set<number>();
    for (const d of list) {
      const f = await freeSlots(db, L, d, day); if (!f.length) continue; f.forEach(m => all.add(m));
      const exp = d.info?.exp || d.info?.years; const pic = await b64(mediaMap(c, 'avatar', d.name) || '');
      const on = `${fmtMin(f[0])} – ${fmtMin(f[f.length - 1] + 15)}`;
      const yrs = exp || (String(d.profile || '').match(/(\d+)\+?\s*(?:years|yrs)/i) || [])[1];
      doctors.push({ id: d.id, title: clip(d.name, 30), description: clip([d.degree || d.speciality || d.dept, yrs ? `${yrs}+ years` : ''].filter(Boolean).join(' · '), 300), ...(pic ? { image: pic } : {}) });
    }
    if (!doctors.length) return { screen: 'WHEN', data: { error_message: `No free times on ${dayLabel(day)}. Please pick another day.` } };
    let ts = [...all].sort((a, b) => a - b); for (let k = 2; ts.length > 20; k++) ts = [...all].sort((a, b) => a - b).filter(m => m % (15 * k) === 0 || false); // WhatsApp shows at most 20 chips: thin to every 30/45 min on long days
    if (!ts.length) ts = [...all].sort((a, b) => a - b); if (ts.length > 20) ts = ts.slice(0, 20);
    const times = ts.map(m => ({ id: fmtMin(m), title: fmtMin(m) }));
    const brObj = branches.find((b: any) => b.id === br) || branches[0];
    return { screen: 'DOCTOR', data: { doctors, times, caption: `${brTitle(brObj || {}, L)} · ${dayLabel(day)}` } };
  }
  if (x.step === 'doctor') {
    const d = docs.find((y: any) => y.id === x.doc); const m = parseTime(x.time);
    if (!d || m < 0) return { screen: 'DOCTOR', data: { error_message: 'Please pick a doctor and a time.' } };
    const f = await freeSlots(db, L, d, day);
    if (!f.includes(m)) { const near = f.find(y => y >= m) ?? f[0]; return { screen: 'DOCTOR', data: { error_message: near != null ? `${d.name} is not free at ${x.time}. Nearest free time: ${fmtMin(near)}.` : `${d.name} has no free time that day.` } }; }
    const w = await db.one<any>('SELECT name FROM wa_contacts WHERE clinic_id = $1 AND phone = $2', [clinicId, who.p]).catch(() => null);
    return { screen: 'WHO', data: { pname: clip(w?.name || '', 40) } };
  }
  if (x.step === 'more') {
    const d = docs.find((y: any) => y.id === x.doc); const br = branches.find((b: any) => b.id === x.branch) || branches[0];
    const fee = feeOf(L, d);
    const rows: [string, string][] = [['Service', clip(x.svc || 'Consultation', 34)], ['Doctor', clip(d?.name || '', 34)], ['Date and time', `${DateTime.fromISO(day).toFormat('ccc d LLL')}, ${x.time}`], ['Where', clip(placeOf(L, br), 34)], ['Patient', clip(`${x.name || ''}${x.age ? ', ' + x.age : ''}`, 34)], ['Contact', '+' + String(who.p).replace(/^(\d{2})(\d{5})(\d{5})$/, '$1 $2 $3')]];
    return { screen: 'CONFIRM', data: { card: await cardPng(rows), fee: fee ? `₹${fee}` : 'as per clinic' } };
  }
  return { screen: req.screen || 'SERVICE', data: {} };
}

/* ---------------- the booking box picture ---------------- */
const FONTS = () => ['Inter-Regular.otf', 'Inter-SemiBold.otf'].map(f => new URL('../../fonts/' + f, import.meta.url).pathname).filter(f => existsSync(f));
const esc = (s: string) => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as any)[ch]);
async function cardPng(rows: [string, string][]) {
  const k = 4, W = 343 * k, pad = 14 * k, lh = 25 * k, fs = 15 * k, H = pad * 2 + lh * (rows.length - 1) + fs + 6 * k;
  const txt = rows.map(([a, v], i) => { const y = pad + fs * 0.85 + i * lh; return `<text x="${pad}" y="${y}" font-size="${fs}" fill="#66707A" font-family="Inter, DejaVu Sans, sans-serif">${esc(a)}</text><text x="${W - pad}" y="${y}" font-size="${fs}" font-weight="600" text-anchor="end" fill="#111827" font-family="Inter, DejaVu Sans, sans-serif">${esc(v)}</text>`; }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#ffffff"/><rect width="${W}" height="${H}" rx="${12 * k}" fill="#F3F4F6"/>${txt}</svg>`;
  try { const { Resvg } = await import('@resvg/resvg-js' as any); return Buffer.from(new Resvg(svg, { font: { loadSystemFonts: true, fontFiles: FONTS(), defaultFontFamily: 'Inter' } }).render().asPng()).toString('base64'); }
  catch (e) { console.error('card png', e); return ''; }
}

/* ---------------- the appointment PDF (/wa-doc/<id>.<sig>.pdf) ---------------- */
export async function apptPdf(db: Db, file: string): Promise<Buffer | null> {
  const m = String(file || '').match(/^(a[a-z0-9]+)\.([A-Za-z0-9_-]{16})\.pdf$/); if (!m) return null;
  const row = await db.one<any>('SELECT clinic_id FROM appointments WHERE id = $1', [m[1]]); if (!row || sign(row.clinic_id + ':' + m[1]) !== m[2]) return null;
  const v = await apptView(db, row.clinic_id, m[1]); if (!v) return null;
  const { a, L, br } = v; const brPhone = br?.phone || '';
  const rows: [string, string][] = [['Patient', a.name], ['Doctor', a.dname || ''], ['', a.dspec || ''], ['Date and time', `${DateTime.fromISO(v.day).toFormat('ccc d LLL yyyy')}, ${v.time}`], ['Token', String(v.token)], ['Visit', clip(a.reason || 'Consultation', 48)], ['Where', clip(v.place, 48)]];
  return pdfDoc(L.clinic.name, br?.address || '', brPhone, a.id.toUpperCase().slice(0, 7), rows, v.fee, String(a.notes || '').includes('Insurance') ? 'Insurance / TPA' : String(a.notes || '').includes('not sure') ? 'To be confirmed at reception' : 'Pay at the clinic (cash / UPI)', DateTime.fromJSDate(new Date(a.created_at)).setZone(TZ).toFormat('d LLL yyyy, h:mm a'));
}
/** A small hand-made PDF (A5, built-in Helvetica) so no extra library is needed. */
function pdfDoc(clinic: string, address: string, phone: string, ref: string, rows: [string, string][], fee: number, pay: string, booked: string) {
  const W = 420, H = 595; const ops: string[] = []; const P = (s: string) => String(s).replace(/₹/g, 'Rs. ').replace(/[\\()]/g, ch => '\\' + ch).replace(/[^\x20-\xFF]/g, ' ');
  const rgb = (h: string) => [1, 3, 5].map(i => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
  const rect = (x: number, y: number, w: number, h: number, c: string) => ops.push(`${rgb(c)} rg ${x} ${y} ${w} ${h} re f`);
  const text = (x: number, y: number, s: string, size: number, c: string, bold = false, right = false) => { const w = right ? s.length * size * (bold ? 0.56 : 0.52) : 0; ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${rgb(c)} rg ${(x - w).toFixed(1)} ${y} Td (${P(s)}) Tj ET`); };
  const line = (y: number) => ops.push(`${rgb('#E4E7EC')} RG 0.8 w 28 ${y} m ${W - 28} ${y} l S`);
  const NAVY = '#0D2C68', GREY = '#667085', DARK = '#1D2939';
  rect(0, H - 92, W, 92, NAVY);
  text(28, H - 44, clinic.toUpperCase(), 17, '#FFFFFF', true); text(28, H - 62, clip(address || 'Clinic', 60), 9, '#A0D2FF');
  text(W - 28, H - 44, 'Appointment slip', 9, '#FFFFFF', false, true); text(W - 28, H - 62, ref, 11, '#FFFFFF', true, true);
  let y = H - 126; rect(28, y - 6, 108, 22, '#12805C'); text(38, y + 1, 'CONFIRMED', 9.5, '#FFFFFF', true); text(W - 28, y + 1, `Booked ${booked} via WhatsApp`, 8, GREY, false, true);
  y -= 38; rect(28, y - rows.length * 21 + 8, W - 56, rows.length * 21 + 14, '#F3F6FA');
  for (const [k, v] of rows) { text(42, y, k, 9.5, GREY); text(W - 42, y, clip(v, 46), k ? 9.5 : 8.5, k ? NAVY : GREY, !!k, true); y -= 21; }
  y -= 22; text(28, y, 'Payment', 11, NAVY, true); y -= 20;
  for (const [k, v, b] of [['Consultation fee', fee ? `Rs. ${fee.toFixed(2)}` : 'As per clinic', false], ['Payment', pay, false], ['Amount due at visit', fee ? `Rs. ${fee.toFixed(2)}` : '-', true]] as [string, string, boolean][]) { text(28, y, k, 9.5, b ? NAVY : GREY, b); text(W - 28, y, v, 9.5, NAVY, b, true); line(y - 8); y -= 24; }
  y -= 8; text(28, y, 'Before you come', 11, NAVY, true); y -= 18;
  for (const t of ['- Please arrive 10 minutes early and show this slip at the reception.', '- Bring old prescriptions and test reports, if any.', '- To change or cancel, reply to us on WhatsApp.']) { text(28, y, t, 8.8, DARK); y -= 15; }
  line(58); text(28, 44, clip(`${clinic}${address ? ' | ' + address : ''}${phone ? ' | ' + phone : ''}`, 90), 7.5, GREY); text(28, 33, 'This is an appointment slip, not a tax invoice. Your bill is given at the clinic.', 7.5, GREY);
  const stream = ops.join('\n');
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>', `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`];
  let out = '%PDF-1.4\n'; const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = Buffer.byteLength(out); out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

/* ---------------- typed questions (English, Hinglish, Hindi) ---------------- */
const NORM = (s: string) => String(s || '').toLowerCase().replace(/[?!.,।]/g, ' ').replace(/\s+/g, ' ').trim();
const HAS = (t: string, re: RegExp) => re.test(t);
const R_DOC = /(doctor|docter|doctr|dr\b|dr\.|daktar|डॉक्टर|डाक्टर|डॉ|sir|madam|mam)/;
const R_AVAIL = /(hai|hain|he\b|available|avail|aaye|aaya|aayi|aayenge|aayengi|aa gaye|aa gayi|aaenge|baithe|baithenge|milenge|milega|present|today|aaj|kab|abhi|now|है|हैं|आए|आये|आएंगे|आएँगे|आयेंगे|मिलेंगे|बैठे|बैठेंगे|आज|कब|अभी)/;
const R_TIME = /(timing|timings|time table|open|close|closing|opening|khul|khula|band|samay|kitne baje|kab tak|kab se|समय|टाइम|खुल|बंद|कितने बजे)/;
const R_FEE = /(fee|fees|charge|charges|kitna|kitni|kitne|price|cost|rate|paisa|paise|consultation|फीस|शुल्क|कितना|कितनी|कितने|पैसे|चार्ज)/;
const R_WHERE = /(address|location|locate|kaha|kahan|kidhar|where|direction|map|pata|पता|कहाँ|कहां|किधर|लोकेशन|एड्रेस)/;
const R_MINE = /(my appointment|my booking|mera appointment|meri appointment|meri booking|mera token|my token|token number|booking kab|appointment kab|मेरा|मेरी|मेरा अपॉइंटमेंट|टोकन)/;
const R_CANCEL = /(cancel|radd|cancle|nahi aa|nahi aaunga|nahi aaungi|रद्द|कैंसल|नहीं आ)/;
const R_MOVE = /(reschedule|re schedule|change time|time change|samay badal|time badal|badalna|badal do|postpone|prepone|बदल|बदलना)/;
const R_BOOK = /(book|booking|appointment|appoinment|apointment|slot|बुक|बुकिंग|अपॉइंटमेंट|अपोइंटमेंट|दिखाना|dikhana|dikhwana|milna hai|consult)/;
const R_GREET = /^(hi+|hello+|hey+|namaste|namaskar|hlo|helo|book|booking|appointment|appoinment|book appointment|start)$/;

/** Answers a typed question from live clinic data. Returns false when the question is not clear (the caller shows the menu). */
export async function askReply(db: Db, clinicId: string, phone: string, name: string, text: string): Promise<boolean> {
  const c = await cfgOf(db, clinicId); if (!c) return false;
  const t = NORM(text); if (!t || t.length > 300 || R_GREET.test(t)) return false;
  const { L, s, docs, branches } = await facts(db, clinicId); const en = await langFor(db, clinicId, phone, s);
  const nowM = minuteOf(); const day = today(); const wk = WKD[DateTime.fromISO(day).weekday % 7];
  const ji = en ? '' : ' ji';
  const named = docs.filter((d: any) => String(d.name).toLowerCase().replace(/^dr\.?\s*/, '').split(/[\s.]+/).filter((w: string) => w.length > 2).some((w: string) => new RegExp('\\b' + w + '\\b').test(t)));
  const appt = async () => db.one<any>(`SELECT a.id, a.day, a.minute, d.name AS dname FROM appointments a LEFT JOIN doctors d ON d.id = a.doctor_id WHERE a.clinic_id = $1 AND a.patient_id IN (SELECT id FROM patients WHERE clinic_id = $1 AND (phone = $2 OR phone = $3)) AND a.status = 'booked' AND a.day >= $4 ORDER BY a.day, a.minute LIMIT 1`, [clinicId, phone, phone10(phone), day]).catch(() => null);
  const out: Msg[] = [];
  // 1) cancel / move / my appointment
  if (HAS(t, R_CANCEL) || HAS(t, R_MOVE) || (HAS(t, R_MINE) && !/(doosra|dusra|doosri|dusri|ek aur|naya|nayi|another|new|aur ek|दूसरा|दूसरी|नया|नई|एक और)/.test(t))) {
    const a = await appt();
    if (!a) { const m = await formMsg(db, clinicId, phone, name, en); out.push(textTo(phone, en ? 'You have no upcoming appointment with us.' : 'Aapka koi aane wala appointment nahi hai.')); if (m) out.push(m); await queueOutbox(db, clinicId, out); return true; }
    const v = await apptView(db, clinicId, a.id); const tk = v ? ((v.a.dprefix || '') + v.token) : '';
    const body = `📅 *${en ? 'Your appointment' : 'Aapka appointment'}*\n\n👩‍⚕️ ${a.dname || ''}\n📅 ${dayLong(String(a.day).slice(0, 10))}\n🕙 ${fmtMin(Number(a.minute))}${tk ? `\n🎫 Token: *${tk}*` : ''}`;
    const btns: [string, string][] = HAS(t, R_CANCEL) ? [['ax:' + a.id, en ? 'Cancel it' : 'Cancel karein'], ['ac:' + a.id, en ? 'Reschedule' : 'Samay badlein']] : [['ac:' + a.id, en ? 'Reschedule' : 'Samay badlein'], ['ax:' + a.id, en ? 'Cancel' : 'Cancel karein']];
    out.push(btnMsg(phone, body, btns)); await queueOutbox(db, clinicId, out); return true;
  }
  // 1b) wants to book (also "doosra / ek aur / naya appointment")
  if (HAS(t, R_BOOK) && !HAS(t, R_TIME) && !HAS(t, R_FEE) && !HAS(t, R_WHERE)) {
    const m = await formMsg(db, clinicId, phone, name, en, named.length === 1 ? named[0].id : ''); if (m) { out.push(m); await queueOutbox(db, clinicId, out); return true; } }
  // 2) is the doctor in?
  if (named.length || (HAS(t, R_DOC) && HAS(t, R_AVAIL))) {
    const sitTo = (d: any) => (weekOf(L, d)[wk] || []).map((x: any) => [toMin(x[0]), toMin(x[1])]);
    const line = (d: any) => { const f = d.gender === 'F'; const back = d.status_until ? DateTime.fromISO(new Date(d.status_until).toISOString()).setZone('Asia/Kolkata').toFormat('h:mm a') : '';
      if (d.status === 'leave') return en ? 'is on leave today' : 'aaj chhutti par hain';
      if (d.status === 'away') return en ? `has stepped out${back ? `, back by about ${back}` : ''}` : `abhi clinic se bahar ${f ? 'gayi' : 'gaye'} hain${back ? `, lagbhag ${back} tak wapas ${f ? 'aayengi' : 'aayenge'}` : ''}`;
      if (d.status === 'late') return en ? `is running late${back ? `, expected by about ${back}` : ''}` : `aaj thoda der se ${f ? 'aayengi' : 'aayenge'}${back ? `, lagbhag ${back} tak` : ''}`;
      const sh = sitTo(d); const nowIn = sh.find(([a, b]: number[]) => nowM >= a && nowM < b); const later = sh.find(([a]: number[]) => a > nowM);
      if (nowIn) return en ? `is in the clinic now (till ${fmtMin(nowIn[1])})` : `abhi clinic mein hain (${fmtMin(nowIn[1])} tak)`;
      if (later) return en ? `will be in from ${fmtMin(later[0])} today` : `aaj ${fmtMin(later[0])} se ${f ? 'baithengi' : 'baithenge'}`;
      return en ? 'has no more OPD today' : 'ka aaj ka OPD khatam ho gaya hai'; };
    // 1) a doctor named → that doctor; 2) their own booking → their doctor; 3) otherwise one short line, never a list of everyone
    if (named.length) {
      const rows = named.slice(0, 3).map((d: any) => `👩‍⚕️ *${d.name}* ${line(d)}.`);
      out.push(btnMsg(phone, rows.join('\n'), named.length === 1 ? [['wf_bd:' + named[0].id, 'Book']] : [['wf_book', 'Book'], ['wf_docs', 'Doctors']])); await queueOutbox(db, clinicId, out); return true;
    }
    const a = await appt();
    if (a) { const v = await apptView(db, clinicId, a.id); const d = docs.find((x: any) => x.id === v?.a.doctor_id); const isToday = String(a.day).slice(0, 10) === day;
      const tk = v ? ((v.a.dprefix || '') + v.token) : ''; const when = `${fmtMin(Number(a.minute))}${tk ? ', Token ' + tk : ''}`;
      const body = isToday && d ? (en ? `👩‍⚕️ Your doctor *${d.name}* ${line(d)}.\n\nYour time today: *${when}*` : `👩‍⚕️ Aapke doctor *${d.name}* ${line(d)}.\n\nAaj aapka samay: *${when}*`)
        : (en ? `📅 Your appointment is with *${a.dname}* on *${dayLong(String(a.day).slice(0, 10))}*, ${when}.` : `📅 Aapka appointment *${a.dname}* ke saath *${dayLong(String(a.day).slice(0, 10))}* ko ${when} par hai.`);
      out.push(btnMsg(phone, body, [['ac:' + a.id, en ? 'Reschedule' : 'Samay badlein']])); await queueOutbox(db, clinicId, out); return true; }
    const inNow = docs.filter((d: any) => (!d.status || d.status === 'in') && sitTo(d).some(([x, y]: number[]) => nowM >= x && nowM < y)).length;
    const body = inNow ? (en ? `🩺 *${inNow} doctor${inNow > 1 ? 's are' : ' is'} in the clinic right now.*\nTap Doctors to see who, or book a time.` : `🩺 *Abhi ${inNow} doctor clinic mein hain.*\nKaun hain dekhne ke liye Doctors dabaiye, ya samay book kijiye.`)
      : (en ? '🩺 *No doctor is in the clinic right now.*\nTap Doctors to see their timings, or book a time.' : '🩺 *Abhi koi doctor clinic mein nahi hain.*\nDoctors ka samay dekhne ke liye Doctors dabaiye, ya samay book kijiye.');
    out.push(btnMsg(phone, body, [['wf_docs', 'Doctors'], ['wf_book', 'Book']])); await queueOutbox(db, clinicId, out); return true;
  }
  // 3) timings
  if (HAS(t, R_TIME)) {
    const rows = branches.map((b: any) => { const ds = docs.filter((d: any) => docBranch(d, branches) === b.id); let lo = 1e9, hi = 0; const days = new Set<string>();
      for (const d of ds) for (const k of WKD) for (const x of (weekOf(L, d)[k] || [])) { lo = Math.min(lo, toMin(x[0])); hi = Math.max(hi, toMin(x[1])); days.add(k); }
      const dl = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'].every(k => days.has(k)) ? (days.has('sun') ? 'Every day' : 'Mon – Sat') : [...days].map(k => k[0].toUpperCase() + k.slice(1)).join(', ');
      return hi ? `• *${brTitle(b, L)}* · ${dl}, ${fmtMin(lo)} – ${fmtMin(hi)}` : ''; }).filter(Boolean);
    out.push(btnMsg(phone, (en ? '🕙 *Clinic timings*\n\n' : '🕙 *Clinic ka samay*\n\n') + (rows.join('\n') || (L.clinic.settings.timings || '')), [['wf_book', 'Book']])); await queueOutbox(db, clinicId, out); return true;
  }
  // 4) fees
  if (HAS(t, R_FEE)) {
    const by = new Map<string, number>(); for (const d of docs) { const k = svcOf(d); const f = feeOf(L, d); if (f && (!by.has(k) || f < by.get(k)!)) by.set(k, f); }
    const rows = named.length ? named.map((d: any) => `• *${d.name}* · ₹${feeOf(L, d)}`) : [...by.entries()].map(([k, f]) => `• *${k}* · ${en ? 'from' : 'shuru'} ₹${f}`);
    out.push(btnMsg(phone, (en ? '💳 *Consultation fees*\n\n' : '💳 *Consultation fees*\n\n') + rows.join('\n'), [['wf_book', 'Book'], ['wf_svc', 'Services']])); await queueOutbox(db, clinicId, out); return true;
  }
  // 5) address
  if (HAS(t, R_WHERE)) {
    for (const b of branches.slice(0, 3)) { const geo = (c as any).geoBr?.[b.name] || (c as any).geoBr?.[b.id] || (branches.length === 1 ? c.geo : null);
      if (geo && geo.length === 2) out.push({ messaging_product: 'whatsapp', to: phone, type: 'location', location: { latitude: geo[0], longitude: geo[1], name: clip(placeOf(L, b), 60), address: clip(brAddr(b), 200) } } as any);
      else out.push(textTo(phone, `📍 *${placeOf(L, b)}*\n${brAddr(b)}`)); }
    await queueOutbox(db, clinicId, out); return true;
  }
  return false;
}
/** Unclear or medical text: a short, polite reply (never advice), at most once in 30 minutes. Staff can still answer from Chats. */
export async function askAck(db: Db, clinicId: string, phone: string, name: string): Promise<boolean> {
  const c = await cfgOf(db, clinicId); if (!c) return false;
  const { s } = await facts(db, clinicId); const en = await langFor(db, clinicId, phone, s);
  const seen = await db.one<any>(`SELECT 1 FROM outbox WHERE clinic_id = $1 AND to_phone = $2 AND created_at > now() - interval '30 minutes' AND payload::text LIKE '%samajh nahi paaya%' OR clinic_id = $1 AND to_phone = $2 AND created_at > now() - interval '30 minutes' AND payload::text LIKE '%could not understand%' LIMIT 1`, [clinicId, phone]).catch(() => null);
  if (seen) return false;
  const body = en ? `Sorry${first(name) ? ' ' + first(name) : ''}, I could not understand that. 🙏\nYou can choose from below, or our team will reply to you here shortly.`
    : `Maaf kijiye${first(name) ? ' ' + first(name) + ' ji' : ''}, main yeh samajh nahi paaya. 🙏\nAap neeche se chun sakte hain, ya hamari team aapko yahin jald reply karegi.`;
  await queueOutbox(db, clinicId, [btnMsg(phone, body, [['wf_book', 'Appointment'], ['wf_docs', 'Doctors'], ['wf_svc', 'Services']])]);
  return true;
}
