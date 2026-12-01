/**
 * Role side menu (approved v4 menu mockups, Alok 23 Nov 2026: "ditto mockup ke jaise menu options").
 * Source of the items: Clinic Desk Designs/02 Proposals v4 (menu)/<Role>4-menu-mockup.html.
 *
 * - One menu per job: owner, admin, doctor, reception, nurse, lab, pharmacist, accounts.
 * - An item shows only if this person may open its screen (same permission check as the server: allowed()).
 * - Someone with several jobs (or many permissions) gets a "Mera kaam" switch: the menu AND the home change together.
 * - "Dhundho" searches every screen this person may open (all their jobs), plus patients by name/mobile.
 * - Hide: the small « button hides the menu; the ⋯ button in the top bar brings it back (like reels apps).
 *   Pinned / hidden is remembered on this computer (localStorage 'cd.menuPin').
 *
 * Item = [hinglish label, english label, target, badge()]  target = screen id, or 'tv' | 'changes' | 'mine'.
 * badge() returns '' | [text, cls]  cls '' = grey, 'w' = money waiting, 'b' = needs a call.
 */
import { S, A, SCREENS, go, draw } from './core.js';
import { api } from './api.js';
import { L, T, me, can, qWaiting as waiting, todayVisits, payState, doctor } from './data.js';
import { esc, rs } from './util.js';
import { H, curLang } from './lang.js';
import { MI } from './menuicons.js';
import { jobName } from './jobs.js';

const role = () => me().role || 'reception';
const k = n => (n >= 1000 ? '₹' + (Math.round(n / 100) / 10) + 'k' : rs(n));
const cnt = (n, cls = '') => (n ? [String(n), cls] : '');

/* ---------- live numbers for the badges (all from the state already on screen; no extra calls) ---------- */
const B = {
  wait: () => cnt(waiting().filter(v => v.status === 'waiting').length),
  unpaid: () => cnt(todayVisits().filter(v => ['later', 'none'].includes(payState(v).s) && v.status !== 'left').length, 'w'),
  calls: () => cnt((L().calls || []).filter(c => !c.done).length, 'b'),
  appt: () => cnt((L().appts || []).filter(a => a.date === T()).length),
  follow: () => cnt((L().rx || []).filter(r => r.follow === T()).length),
  vitals: () => cnt(waiting().filter(v => v.status === 'waiting' && (!v.vitals || !Object.keys(v.vitals).length)).length, 'w'),
  dues: () => { const n = (L().dues || []).filter(d => d.kind === 'bill').reduce((a, d) => a + (d.due || 0), 0); return n ? [k(n), 'w'] : ''; },
  ward: () => cnt((L().admissions || []).filter(a => a.status === 'in').length),
  labNew: () => { const n = (L().labs || []).filter(x => x.date === T()).length; return n ? [H(`${n} new`, `${n} naya`), 'w'] : ''; },
  sets: () => cnt((L().sets || []).length),
  money: () => { const n = todayVisits().reduce((a, v) => { const p = payState(v); return a + (p.bill ? (p.net || 0) - (p.due || 0) : 0); }, 0); return n ? [k(n), ''] : ''; },
  cash: () => cnt((L().cashDays || []).filter(d => d.diff && !d.checked).length, 'b'),
  refs: () => { const n = (L().refs || []).filter(r => !r.paid).reduce((a, r) => a + (r.amt || 0), 0); return n ? [k(n), 'w'] : ''; },
  staff: () => cnt((L().staff || []).filter(s => s.active !== false).length),
  docs: () => cnt((L().doctors || []).filter(d => d.active !== false).length),
  devs: () => cnt((L().devices || []).length),
  bills: () => cnt((L().bills || []).filter(b => b.date === T()).length),
  claims: () => cnt((L().claims || []).filter(c => c.status === 'query').length),
  stock: () => { const n = (L().stock || []).filter(i => i.qty <= i.min).length; return n ? [H(`${n} low`, `${n} kam`), 'w'] : ''; },
  f2: () => ['F2', ''],
};

/* ---------- the menus, exactly as in the v4 mockups ---------- */
const h = (hl, en) => ['h', hl, en];
const BOTTOM = ['bottom'];
export const MENUS = {
  reception: [['Aaj ka kaam', 'Today', 'home'], ['Naya patient', 'New patient', 'newp', B.f2], ['Poori line', 'Full queue', 'line', B.wait], ['Paisa lo', 'Take payment', 'paylo', B.unpaid], ['Call aur message', 'Calls & messages', 'msgs', B.calls],
    h('Patient', 'Patients'), ['Appointment', 'Appointments', 'appt', B.appt], ['Video consult', 'Video consults', 'video'], ['Follow-up', 'Follow-ups', 'follow', B.follow], ['Patient', 'Patients', 'patients'], ['Vitals', 'Vitals', 'vit', B.vitals], ['Lab report', 'Lab reports', 'labs'],
    h('Paisa', 'Money'), ['Bill aur refund', 'Bills & refunds', 'bills'], ['Baaki paisa', 'Dues', 'duesE', B.dues], ['Dawai bechna', 'Sell medicine', 'counter'], ['Din band karo', 'Close the day', 'close'],
    h('Aur', 'More'), ['Bharti / ward', 'Admitted / ward', 'ward', B.ward], ['TV screen', 'TV screen', 'tv'], BOTTOM, ['Settings', 'Settings', 'mine']],
  doctor: [['Aaj ka kaam', 'Today', 'home'], ['Ruke hue patient', 'Waiting patients', 'dwait', B.wait], ['Follow-up aaj', 'Follow-ups today', 'follow', B.follow], ['Bharti patient', 'Admitted patients', 'ward', B.ward],
    h('Patient', 'Patients'), ['Patient', 'Patients', 'patients'], ['Lab', 'Lab', 'labs', B.labNew], ['Appointment', 'Appointments', 'appt', B.appt], ['Video consult', 'Video consults', 'video'],
    h('Mera kaam', 'My work'), ['Parchi sets & template', 'Prescription sets & templates', 'rxsetup', B.sets], ['Forms', 'Forms', 'forms'], ['Meri timing aur chhutti', 'My timings & leave', 'mytime'], ['Meri practice', 'My practice', 'practice'], ['Mere patients ki report', 'My patients report', 'reports'],
    BOTTOM, ['Mera letterpad & settings', 'My letterpad & settings', 'padset']],
  owner: [['Aaj ka kaam', 'Today', 'home'], ['Paisa', 'Money', 'money', B.money], ['Cash check', 'Cash check', 'close', B.cash], ['Baaki paisa', 'Dues', 'duesE', B.dues], ['Line', 'Queue', 'line', B.wait],
    h('Business', 'Business'), ['Reports', 'Reports', 'reports'], ['Call aur message', 'Calls & messages', 'msgs', B.calls], ['Video consult', 'Video consults', 'video'], ['Kharche', 'Expenses', 'exp'], ['Munafa', 'Profit & loss', 'pnl'], ['Hisaab kitaab', 'Ledger', 'ledger'], ['Accountant ko bhejo', 'Send to accountant', 'acct37'], ['Referral', 'Referrals', 'refs', B.refs], ['Insurance / TPA', 'Insurance / TPA', 'claims'],
    h('Log', 'People'), ['Team & login', 'Team & logins', 'team', B.staff], ['Doctors, fees, timing', 'Doctors, fees, timings', 'doctors', B.docs], ['Change log', 'Change log', 'changes'],
    h('Setup', 'Setup'), ['Clinic settings', 'Clinic settings', 'settings'], ['Charges & rules', 'Charges & rules', 'feerules'], ['Plan & licence', 'Plan & licence', 'control'], ['Backup', 'Backup', 'offline']],
  admin: [['Aaj ka kaam', 'Today', 'home'], ['Backup', 'Backup', 'offline'],
    h('Log', 'People'), ['Team & login', 'Team & logins', 'team', B.staff], ['Doctors, fees, timing', 'Doctors, fees, timings', 'doctors', B.docs],
    h('Clinic setup', 'Clinic setup'), ['Clinic details', 'Clinic details', 'clinicd'], ['Rate list', 'Rate list', 'prices'], ['Charges & rules', 'Charges & rules', 'feerules'], ['OPD ticket print', 'OPD ticket print', 'padset'], ['Print aur letterhead', 'Print & letterhead', 'print'], ['Lab report format', 'Lab report formats', 'labfmt'], ['WhatsApp message', 'WhatsApp messages', 'wa'],
    h('Computer & data', 'Computers & data'), ['Doosra computer jodo', 'Add another computer', 'lan', B.devs], ['Purane patient laao', 'Bring old patients', 'import'], ['Branch', 'Branches', 'branches'], ['Change log', 'Change log', 'changes'], ['Plan & licence', 'Plan & licence', 'control']],
  nurse: [['Aaj ka kaam', 'Today', 'home'], ['Vitals lena', 'Take vitals', 'vit', B.vitals], ['Poori line', 'Full queue', 'line', B.wait], ['Ward / bharti', 'Ward / admitted', 'ward', B.ward],
    h('Patient', 'Patients'), ['Patient', 'Patients', 'patients'], ['Lab report / photo', 'Lab report / photo', 'labs'], ['Appointment', 'Appointments', 'appt', B.appt], BOTTOM, ['Settings', 'Settings', 'mine']],
  accounts: [['Aaj ka kaam', 'Today', 'home'], ['Paisa lo', 'Take payment', 'paylo', B.unpaid], ['Din band karo', 'Close the day', 'close'],
    h('Paisa', 'Money'), ['Baaki paisa', 'Dues', 'duesE', B.dues], ['Bill aur refund', 'Bills & refunds', 'bills', B.bills], ['Kharche', 'Expenses', 'exp'], ['Hisaab kitaab', 'Ledger', 'ledger'], ['Insurance / TPA', 'Insurance / TPA', 'claims', B.claims],
    h('Report', 'Reports'), ['Reports', 'Reports', 'reports'], ['Accountant ko bhejo', 'Send to accountant', 'acct37'], ['Referral ka paisa', 'Referral payouts', 'refs', B.refs], ['Hisaab ki jaanch', 'Check the accounts', 'money'], BOTTOM, ['Settings', 'Settings', 'mine']],
  pharmacist: [['Aaj ka kaam', 'Today', 'home'], ['Dawai becho', 'Sell medicine', 'counter'], ['Dawai wapas', 'Sales return', 'salesret'], ['Stock', 'Stock', 'stock', B.stock], ['H1 register', 'H1 register', 'h1reg'],
    h('Paisa', 'Money'), ['Meri bill dobara', 'Reprint my bills', 'bills'], ['Baaki paisa', 'Dues', 'duesE'], h('Patient', 'Patients'), ['Patient ki parchi', "Patient's prescription", 'find'], BOTTOM, ['Settings', 'Settings', 'mine']],
  lab: [['Aaj ka kaam', 'Today', 'home'], ['Test baaki', 'Tests pending', 'labjob'], ['Report jodo', 'Add a report', 'labs+'],
    h('Patient', 'Patients'), ['Patient dhundho', 'Find a patient', 'find'], ['Aaj ke patient', "Today's patients", 'line', B.wait], BOTTOM, ['Test format', 'Test formats', 'labfmt']],
};

/* ---------- which jobs this person can switch between ---------- */
/** Their own job, extra jobs given in Staff (also), and jobs their permissions cover. Owner: every job. */
export function jobsOf() {
  const r = role(); const m = me();
  if (r === 'owner') return ['owner', 'doctor', 'reception', 'nurse', 'pharmacist', 'lab', 'accounts', 'admin'].filter(j => j === 'owner' || j === 'doctor' || jobUsed(j));
  const js = [r, ...(m.also || [])];
  if (can('front')) js.push('reception');
  if (can('accounts')) js.push('accounts');
  if (can('setup') || can('staff')) js.push('admin');
  return [...new Set(js)].filter(j => MENUS[j]);
}
/** Owner sees a job in the switch only if the clinic uses it (someone has that job, or its add-on is on). */
function jobUsed(j) { const st = L().staff || []; if (st.some(s => s.role === j || (s.also || []).includes(j))) return true;
  if (j === 'reception' || j === 'accounts' || j === 'admin') return true;
  if (j === 'pharmacist') return (L().boxes || {}).m_stock !== false;
  if (j === 'lab') return (L().boxes || {}).m_labs !== false;
  return false; }
/** The job whose menu + home are on screen now (remembered per person on this computer). */
export function curJob() { const js = jobsOf(); let j = S.homeJob;
  // 0.9.37 (audit): a job picked from "My work" is kept for that day only — next day the person opens on their own job again
  if (!js.includes(j)) { try { const [jj, dd] = String(localStorage.getItem('cd.homeJob.' + me().phone) || '').split('|'); j = dd === T() ? jj : ''; } catch { } }
  if (!js.includes(j)) j = js[0] || role(); S.homeJob = j; return j; }

/* ---------- can this item open? ---------- */
const OK = id => !window.CD_allowed || window.CD_allowed(id);
function canOpen(t) {
  if (['setup7', 'setup5', 'm3', 'addons', 'classic', 'opd'].includes(t)) return false; // 0.9.38: old hubs / doubles are not offered in search (Settings is the one hub)
  if (t === 'home' || t === 'mine') return true;
  if (t === 'tv') return can('front') || role() === 'owner';
  if (t === 'changes') return role() === 'owner' || can('setup') || can('staff');
  if (t === 'labs+') return OK('labs');
  return OK(t);
}
const J37 = { callsE: 'msgs', labjob: 'labs', staff: 'team', lan: 'team', stlog: 'team', clinic: 'clinicd' }; // 0.9.37 joined screens light up their one menu item
const isOn = t => t === 'labs+' ? false : (S.screen === t || J37[S.screen] === t || (t === 'home' && !S.screen) || (t === 'desk' && ['deskPad', 'desk9'].includes(S.screen)) || (t === 'dwait' && S.screen === 'desk') || (t === 'patients' && S.screen === 'pfile'));

/* ---------- open an item ---------- */
A.rmGo = t => { if (!pinned()) S.rmOpen = false; S.rmQ = '';
  if (t === 'tv') return A.tvOpen && A.tvOpen();
  if (t === 'changes') return go('stlog'); // audit 29 Nov: the activity log (every change, before → after) — the old masters page showed nothing
  if (t === 'labs+') { S.f.lbNew = true; return go('labs'); }
  go(t); };

/* ---------- pin / hide ---------- */
/* 30 Nov 2026 (Alok): on a phone the menu is a drawer (⋯ or "Menu" in the bottom bar), never a column that squeezes the screen */
export const isPhone = () => { try { return window.matchMedia('(max-width:760px)').matches; } catch { return false; } };
export const pinned = () => { if (isPhone()) return false; try { return localStorage.getItem('cd.menuPin') !== '0'; } catch { return true; } };
A.rmPin = on => { try { localStorage.setItem('cd.menuPin', on ? '1' : '0'); } catch { } S.rmOpen = false; draw(); };
A.rmToggle = () => { if (pinned()) A.rmPin(false); else { S.rmOpen = !S.rmOpen; draw(); if (S.rmOpen) setTimeout(() => { const i = document.getElementById('rmq'); if (i) i.blur(); }); } };
A.rmJob = j => { S.homeJob = j; try { localStorage.setItem('cd.homeJob.' + me().phone, j + '|' + T()); } catch { } S.rmJobOpen = false; go('home'); };

/* ---------- search: every screen of every job this person has, and patients ---------- */
function searchHits(q) {
  q = q.toLowerCase().trim(); if (!q) return [];
  const seen = new Set(); const hits = [];
  for (const j of jobsOf()) for (const it of MENUS[j]) { if (it[0] === 'h' || it[0] === 'bottom') continue; const [hl, en, t] = it;
    if (seen.has(t) || !canOpen(t)) continue; if ((hl + ' ' + en).toLowerCase().includes(q)) { seen.add(t); hits.push({ hl, en, t, sub: jobName(j) }); } }
  for (const m of (window.NAV_TREE || [])) for (const i of m.items) { const [id, , label] = i; if (seen.has(id) || !canOpen(id)) continue;
    if ((label + ' ' + (m.label || '')).toLowerCase().includes(q)) { seen.add(id); hits.push({ hl: label, en: label, t: id, sub: m.label || '' }); } }
  const pts = (L().patients || []).filter(p => (p.name || '').toLowerCase().includes(q) || String(p.phone || '').includes(q)).slice(0, 5);
  return hits.slice(0, 8).concat(OK('find') ? pts.map(p => ({ hl: p.name, en: p.name, t: 'pt:' + p.id, sub: String(p.phone || '').slice(-10) })) : []);
}
A.rmFind = v => { S.rmQ = v; S.rmI = 0; const box = document.getElementById('rmres'); if (box) box.outerHTML = resultsHtml(); else draw(); };
A.rmKey = e => { const hs = searchHits(S.rmQ || '');
  if (e.key === 'ArrowDown') { S.rmI = Math.min((S.rmI || 0) + 1, hs.length - 1); A.rmFind(S.rmQ); e.preventDefault(); }
  else if (e.key === 'ArrowUp') { S.rmI = Math.max((S.rmI || 0) - 1, 0); A.rmFind(S.rmQ); e.preventDefault(); }
  else if (e.key === 'Enter' && hs[S.rmI || 0]) A.rmHit(hs[S.rmI || 0].t);
  else if (e.key === 'Escape') { S.rmQ = ''; e.target.value = ''; e.target.blur(); draw(); } };
A.rmHit = t => { S.rmQ = ''; if (t.startsWith('pt:')) { if (!pinned()) S.rmOpen = false; return go('pfile', { pid: t.slice(3) }); } A.rmGo(t); };
function resultsHtml() { const q = S.rmQ || ''; if (!q.trim()) return '<div id="rmres"></div>'; const hs = searchHits(q);
  return `<div id="rmres" class="rmres">${hs.length ? hs.map((x, n) => `<a class="${n === (S.rmI || 0) ? 'on' : ''}" onmousedown="event.preventDefault();A.rmHit('${esc(x.t)}')"><span>${esc(H(x.en, x.hl))}</span><small>${esc(x.sub)}</small></a>`).join('') : `<div class="rmnone">${H('Nothing found', 'Kuch nahi mila')}</div>`}</div>`; }

/* ---------- draw ---------- */
const ico = lab => `<svg viewBox="0 0 24 24">${MI[lab] || MI['Aaj ka kaam']}</svg>`;
export function roleMenuHtml() {
  const job = curJob(); const list = MENUS[job] || MENUS.reception; const js = jobsOf();
  let out = ''; let pendingH = null; let afterBottom = false;
  for (const it of list) {
    if (it[0] === 'h') { pendingH = it; continue; }
    if (it[0] === 'bottom') { afterBottom = true; out += '<div class="bottom">'; continue; }
    const [hl, en, t, bf] = it; if (!canOpen(t)) continue;
    if (pendingH) { out += `<h4>${esc(H(pendingH[2], pendingH[1]))}</h4>`; pendingH = null; }
    let b = ''; try { b = bf ? bf() : ''; } catch { b = ''; }
    out += `<a class="${isOn(t) ? 'on' : ''}" onclick="A.rmGo('${t}')">${ico(hl)}<span>${esc(H(en, hl))}</span>${b ? `<em class="${b[1]}">${esc(b[0])}</em>` : ''}</a>`;
  }
  // 30 Nov 2026: Help lives here (no floating button over the screen)
  const helpA = `<a onclick="A.w7HelpOpen && A.w7HelpOpen()"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5M12 16.5v.5"/></svg><span>${esc(H('Help', 'Help'))}</span></a>`;
  if (afterBottom) out += helpA + '</div>'; else out += '<div class="bottom">' + helpA + '</div>';
  const sw = js.length > 1 ? `<div class="rmjob"><button class="rmjobb" onclick="A.set('rmJobOpen',${!S.rmJobOpen})"><span>${H('My work', 'Mera kaam')}</span><b>${esc(jobName(job))}</b><i>▾</i></button>
    ${S.rmJobOpen ? `<div class="rmjobm">${js.map(j => `<button class="${j === job ? 'on' : ''}" onclick="A.rmJob('${j}')">${esc(jobName(j))}</button>`).join('')}</div>` : ''}</div>` : '';
  const hideBtn = pinned() ? `<button class="rmhide" title="${H('Hide menu', 'Menu chhupao')}" onclick="A.rmPin(false)">«</button>` : `<button class="rmhide" title="${H('Keep menu open', 'Menu khula rakho')}" onclick="A.rmPin(true)">📌</button>`;
  // 30 Nov 2026 (Alok): on a phone there is no top bar — who I am, doctor in/out and Sign out live at the top of this drawer
  const m = me(); const ini = String(m.name || '?').replace(/^Dr\.?\s*/i, '').split(' ').filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase();
  const d = doctor(); const docIn = d.status === 'in';
  const phAcc = isPhone() ? `<div class="rmacc"><span class="rmav">${esc(ini)}</span><div class="rmwho"><b>${esc(m.name || '')}</b><small>${esc(jobName(curJob()))} · ${esc(L().name || '')}</small></div><button class="rmout" onclick="A.logout()">${H('Sign out', 'Sign out')}</button></div>
    ${['doctor', 'owner'].includes(m.role) || curJob() === 'doctor' ? `<button class="rmdoc ${docIn ? 'in' : ''}" onclick="A.doc('${docIn ? 'out' : 'in'}'${docIn ? ',15' : ''})"><b></b>${esc(d.short || d.name || '')} · ${docIn ? H('In clinic', 'Clinic mein') : H('Stepped out', 'Bahar')}<span>${docIn ? H('Step out', 'Bahar jao') : H("I'm back", 'Aa gaye')}</span></button>` : ''}<div class="seg rmlang"><button class="${curLang() === 'hl' ? 'on' : ''}" onclick="A.lang('hl')">Hinglish</button><button class="${curLang() === 'en' ? 'on' : ''}" onclick="A.lang('en')">English</button></div>` : '';
  return `${phAcc}<div class="rmtop"><label class="rmfind"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="rmq" placeholder="${H('Search…', 'Dhundho…')}" value="${esc(S.rmQ || '')}" autocomplete="off" oninput="A.rmFind(this.value)" onkeydown="A.rmKey(event)"><kbd>Ctrl K</kbd></label>${hideBtn}</div>
    ${resultsHtml()}${S.rmQ && S.rmQ.trim() ? '' : sw + out}`;
}
/** Put the menu on the page (called from app.js on every draw in the calm look). */
export function mountRoleMenu(show) {
  let el = document.getElementById('rm');
  const main = document.querySelector('.main');
  if (!show) { if (el) el.remove(); document.getElementById('phnav')?.remove(); document.body.classList.remove('rmon', 'rmhid', 'rmover', 'phon'); return; }
  if (!el) { el = document.createElement('aside'); el.id = 'rm'; el.className = 'rm'; const body = document.getElementById('body'); main.insertBefore(el, body); }
  const pin = pinned(); document.body.classList.add('rmon'); document.body.classList.toggle('rmhid', !pin); document.body.classList.toggle('rmover', !pin && !!S.rmOpen);
  const a = document.activeElement; const typing = a && a.id === 'rmq';
  if (typing) { const box = document.getElementById('rmres'); if (box) box.outerHTML = resultsHtml(); return; }
  { const h = roleMenuHtml(); if (el._last !== h) { el.innerHTML = h; el._last = h; } } // 1 Dec 2026: rebuild only when something changed, so a tap on a phone never lands on a fresh copy
  phoneNav();
}
/** Phone: a bottom bar with the first three things of this job + Menu (like any phone app). */
function phoneNav() {
  let nav = document.getElementById('phnav');
  if (!isPhone()) { if (nav) nav.remove(); document.body.classList.remove('phon'); return; }
  const list = MENUS[curJob()] || MENUS.reception; const top = [];
  for (const it of list) { if (it[0] === 'h') continue; if (it[0] === 'bottom') break; const [hl, en, t, bf] = it; if (!canOpen(t)) continue; top.push([hl, en, t, bf]); if (top.length === 3) break; }
  const short = en => ({ 'Waiting patients': 'Waiting', 'Follow-ups today': 'Follow-ups', 'Admitted patients': 'Admitted', 'Full queue': 'Queue', 'New patient': 'New' }[en] || en);
  const shortH = hl => ({ 'Ruke hue patient': 'Ruke hue', 'Follow-up aaj': 'Follow-up', 'Bharti patient': 'Bharti', 'Naya patient': 'Naya' }[hl] || hl);
  const items = top.map(([hl, en, t, bf]) => { let b = ''; try { b = bf ? bf() : ''; } catch { b = ''; }
    return `<a class="${isOn(t) ? 'on' : ''}" onclick="A.rmGo('${t}')">${ico(hl)}<span>${esc(H(short(en), shortH(hl)))}</span>${b && /^\d+$/.test(String(b[0])) ? `<em>${esc(b[0])}</em>` : ''}</a>`; }).join('');
  const html = items + `<a class="${S.rmOpen ? 'on' : ''}" onclick="event.stopPropagation();A.rmToggle()"><svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg><span>${esc(H('Menu', 'Menu'))}</span></a>`;
  if (!nav) { nav = document.createElement('nav'); nav.id = 'phnav'; nav.className = 'phnav'; document.body.appendChild(nav); }
  if (nav._last !== html) { nav.innerHTML = html; nav._last = html; } document.body.classList.add('phon');
}
// crossing the phone size (rotate, resize) redraws once
let wasPhone = isPhone(); window.addEventListener('resize', () => { const p = isPhone(); if (p !== wasPhone) { wasPhone = p; S.rmOpen = false; draw(); } });
/** The ⋯ button that sits in the top bar (shows / hides the menu). */
export const menuDots = () => isPhone() ? '' : `<button class="rmdots" title="${H('Menu', 'Menu')}" onclick="A.rmToggle()" aria-label="Menu">⋯</button>`; // phone: "Menu" lives in the bottom bar
/** Ctrl+K → the Dhundho box. */
export function focusFind() { if (!pinned()) { S.rmOpen = true; draw(); } setTimeout(() => { const i = document.getElementById('rmq'); if (i) { i.focus(); i.select(); } }, 30); }
// 1 Dec 2026: a tap can redraw the menu before this runs, which takes the tapped button off the page — so check the path the tap travelled, not where the button is now
document.addEventListener('click', e => { const path = e.composedPath ? e.composedPath() : []; const inside = sel => path.some(n => n && n.matches && n.matches(sel)) || !!(e.target.closest && e.target.closest(sel));
  if (!document.contains(e.target) && !path.length) return;
  if (S.rmOpen && !pinned() && !inside('#rm') && !inside('.rmdots') && !inside('#phnav')) { S.rmOpen = false; draw(); }
  if (S.rmJobOpen && !inside('.rmjob')) { S.rmJobOpen = false; draw(); } });
void api;

/* ---------- "Settings" at the bottom of a staff menu: this person's own settings ---------- */
SCREENS.mine = () => { const m = me(); const row = (t, d, btn) => `<div class="card pad" style="display:flex;align-items:center;gap:18px"><div style="flex:1"><b style="font-size:18px">${t}</b><div class="hint">${d}</div></div>${btn}</div>`;
  return [H('My settings', 'Meri settings'), esc(m.name || ''), `<div style="display:flex;flex-direction:column;gap:14px;max-width:760px">
    ${row(H('Language', 'Bhasha'), H('What you read on screen', 'Screen par kis bhasha mein padhna hai'), `<div class="seg"><button class="${curLang() === 'hl' ? 'on' : ''}" onclick="A.lang('hl')">Hinglish</button><button class="${curLang() === 'en' ? 'on' : ''}" onclick="A.lang('en')">English</button></div>`)}
    ${row(H('My PIN', 'Mera PIN'), H('4 digits to sign in on this computer', 'Is computer par 4 ank se sign in'), `<button class="btn2" onclick="A.modal('setpin')">${H('Change PIN', 'PIN badlo')}</button>`)}
    ${row(H('Side menu', 'Side menu'), pinned() ? H('Stays open. Hide it with « or the ⋯ button.', 'Khula rehta hai. « ya ⋯ se chhupa sakte hain.') : H('Hidden. Open it with ⋯ at the top left.', 'Chhupa hai. Upar baayein ⋯ se kholo.'), `<button class="btn2" onclick="A.rmPin(${!pinned()})">${pinned() ? H('Hide', 'Chhupao') : H('Keep open', 'Khula rakho')}</button>`)}
    ${row(H('Closed tips', 'Band ki hui cheezein'), H('Tips and cards you closed with ×', 'Jo tips aur cards aapne × se band kiye'), `<button class="btn2" onclick="A.undismissAll()">${H('Show them again', 'Wapas dikhao')}</button>`)}
    ${row(H('Sign out', 'Sign out'), H('When you leave this computer', 'Jab computer chhod kar jaayein'), `<button class="btn2" onclick="A.logout()">${H('Sign out', 'Sign out')}</button>`)}
  </div>`]; };

// Phone fit: only a grid that is wider than the screen becomes one column.
// Grids that already fit (home cards etc.) are left exactly as designed.
function phoneFit() {
  if (!isPhone()) { document.querySelectorAll('.phfit').forEach(e => e.classList.remove('phfit')); return; }
  const W = window.innerWidth + 1;
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (const e of document.querySelectorAll('#body *, .modal *, .mbox *, .w7r .body *')) {
      if (e.classList.contains('phfit') || e.classList.contains('phkeep') || e.classList.contains('tr')) continue;
      const cs = getComputedStyle(e);
      if (cs.display !== 'grid' && cs.display !== 'inline-grid') continue;
      if (cs.gridTemplateColumns.split(' ').length < 2) continue;
      const r = e.getBoundingClientRect();
      const cols = cs.gridTemplateColumns.split(' ').map(parseFloat);
      const squeezed = !!e.closest('.w7r') && cols.some(c => c < 60); // setup screens: a column crushed to a sliver also counts
      if (r.width && (r.right > W || e.scrollWidth > e.clientWidth + 1 || squeezed)) { e.classList.add('phfit'); changed = true; }
    }
    if (!changed) break;
  }
}
let _pfT = 0;
const _pfQ = () => { clearTimeout(_pfT); _pfT = setTimeout(phoneFit, 30); };
try {
  new MutationObserver(_pfQ).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('resize', _pfQ);
} catch {}
