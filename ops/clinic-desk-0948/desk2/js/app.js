/**
 * Clinic Desk — computer app. Entry point: sign-in, sidebar, top bar, drawing the current screen.
 * Screens live in js/screens/*.js and register themselves in SCREENS.
 */
import { api } from './api.js';
import { $, esc, initials, toast, digits, dayLong, hm } from './util.js';
import { S, SCREENS, MODALS, R, go, inp } from './core.js';
import { loginView, LOGO, V4, firstSigninView, joinActive, joinView } from './login.js';
import { firstView } from './screens/firstrun.js';
import { india, L, me, doctor, doctors, curDocId, pickDoc, waiting, qWaiting, todayVisits, can, logoHtml, branches, branch, curBr, pickBr, manyBr } from './data.js';
import { icon } from './icons.js';
import { H, curLang, setLang } from './lang.js';
import { printOut, headHtml } from './print.js';
import './screens/dash.js';
import './screens/extras.js';
import './screens/front.js';
import './screens/doctor.js';
import './screens/money.js';
import './screens/reports.js';
import './screens/msgs.js'; // 29 Nov 2026: Messages — chats, enquiries, send to many, reviews, auto messages, log
import './screens/setup.js';
import './screens/home.js';
import './screens/ward.js';
import './screens/doctors.js';
import './screens/masters.js';
import './screens/users.js';
import './screens/accounts.js'; // Ledger & vouchers
import './screens/labfmt.js';
import './screens/nabh.js';
import './screens/setupfile.js';
import { m3View } from './screens/m3.js';
import { oneRoute } from './screens/one38.js'; // 0.9.38 one place for each thing
import { s5View, ownerBar, IS_MAIN } from './screens/setup5.js';
import { w7View, w7FirstView, setupComplete, helpButton } from './screens/setup7.js';
const ONLINE_SITE = () => !window.cdDesk && !['localhost', '127.0.0.1'].includes(location.hostname) && /(^|\.)okaybridge\.com$/i.test(location.hostname);
import { startHqBar } from './hqbar.js'; // 0.9.45 OkayBridge notices + support visits // 0.9.16 Windows-style setup + Masters + help (v21) // Clinic setup v5 (Practo style) + 0.9.12 Overview / open desk
import './screens/abdm.js';
import './screens/waconnect.js'; // WhatsApp connect (owner pastes Meta keys)
import './screens/team.js';
import './screens/staff32.js';
import './screens/settings33.js';
import './screens/left35.js';
import './screens/homes37.js'; // 0.9.37 (29 Nov 2026, M1–M3): owner, doctor, pharmacist homes
import './screens/more37.js';
import './screens/acct39.js'; // 0.9.39 sign-in safety: change password, where signed in, owner recovery code // 0.9.37 (M4–M9): joined screens, growth chart, sales return, send to accountant, calmer reports // 29 Nov 2026: Leftovers 0.9.35 — message credits, SMS backup, health questions, vaccination chart, consult draft
import './screens/extras34.js'; // 29 Nov 2026: Extras 0.9.34 — lab orders, files from the phone, signed consent, video consults, profit & loss // 29 Nov 2026: Settings 0.9.33 — grouped settings home, clinic details, printing per document, lists & templates // 29 Nov 2026: Staff 0.9.32 — clean list, person page, attendance, salary, activity log, team chat
import './screens/approved.js'; // 28 Nov 2026 approved changes (C1–C12)
import './screens/purchase.js';
import './screens/forms44.js'; // 0.9.44 N3 forms
import './screens/money3.js';
import './screens/ppage.js'; // 29 Nov 2026: patient page (all sections; dental parts for dental clinics) + My practice // 29 Nov 2026: billing phase 3 — dues by age, reminders, advance back, estimates, statement // 29 Nov 2026: Pharmacy phase 2 — purchase bills, suppliers, returns
import './screens/pa.js'; // 28 Nov 2026 approved: Patients & Appointments (P1–P9, A1–A8)
import './ask.js';
import { mountRoleMenu, menuDots, focusFind, curJob } from './rolemenu.js';
import { applyDismiss } from './dismiss.js'; // × on every tip / note / now-card // v4 role side menu (23 Nov 2026)
import { licBanner } from './screens/control.js';
import './opdprint.js'; // OPD ticket print + its settings screen // Staff (easy): new staff by role, their details, owner-set password // ABDM readiness // lab test formats + printed lab report // Users & permissions (replaces the old staff screen) // Service master + Service charge master (replace the old price list) // after setup.js: the Doctor master replaces the old doctors screen

MODALS.palette = () => { const q = String(S.pal || '').toLowerCase().trim();
  const list = ITEMS.filter(x => sees(x.i[3], x.i[0]) && (!q || (x.i[2] + ' ' + (x.m.label || '')).toLowerCase().includes(q))).slice(0, 9); S.palList = list.map(x => x.i[0]);
  return `<div class="mbox pal"><div class="palin">${icon('search', 18)}<input id="palq" placeholder="Go to… (OPD, bills, expenses, staff)" value="${esc(S.pal || '')}" autocomplete="off"
    oninput="S.pal=this.value;S.palI=0;A.modal('palette')" onkeydown="if(event.key==='ArrowDown'){S.palI=Math.min((S.palI||0)+1,S.palList.length-1);A.modal('palette');event.preventDefault()}else if(event.key==='ArrowUp'){S.palI=Math.max((S.palI||0)-1,0);A.modal('palette');event.preventDefault()}else if(event.key==='Enter'&&S.palList[S.palI||0])A.palGo(S.palList[S.palI||0])"></div>
    <div class="pall">${list.map((x, n) => `<button class="${n === (S.palI || 0) ? 'on' : ''}" onclick="A.palGo('${x.i[0]}')">${icon(x.i[1])}<span>${x.i[2]}</span><small>${x.m.label || ''}</small></button>`).join('') || '<div class="pad sm">Nothing found.</div>'}</div></div>`; };
MODALS.setpin = () => `<div class="mbox" style="width:400px"><div class="pad" style="border-bottom:1px solid var(--line)"><b style="font-size:17px">Set your 4-digit PIN</b><div class="sm">On this computer you will then just tap your name and type it. Works without internet.</div></div>
  <div class="pad grid" style="gap:12px"><div class="fld"><label>PIN</label><input class="in mono" type="password" inputmode="numeric" maxlength="4" id="f_newpin" oninput="A.field('newpin',this.value)"></div><div class="fld"><label>Type it again</label><input class="in mono" type="password" inputmode="numeric" maxlength="4" id="f_newpin2" oninput="A.field('newpin2',this.value)" onkeydown="if(event.key==='Enter')A.setPin()"></div><div class="hint">Not 1234 or 1111. Do not share it — every bill shows who made it.</div></div>
  <div class="foot"><button class="btn2" onclick="A.modal(null)">Later</button><button class="btn" onclick="A.setPin()">Save PIN</button></div></div>`;

/* Sidebar: modules like a hospital system (Front office, Billing, Accounts…), each folds open like a dropdown.
   Item: [screen id, icon, label, who, badge()]. who = permission areas (see src/domain/perms.ts) or 'doc' (doctor + owner).
   A person sees only the items their role/permissions allow; empty modules disappear. */
const qn = () => qWaiting().filter(v => v.status !== 'booked').length || '';
const NAV = [
  { k: 'dash', items: [['dash', 'home', 'Dashboard', 'all']] },
  { k: 'front', label: 'Front office', icon: 'queue', items: [['opd', 'queue', 'OPD queue', 'front', qn], ['reg', 'userPlus', 'Register patient', 'front'], ['appt', 'calendar', 'Appointments', 'front doc', () => (L().appts || []).filter(a => a.date === api.state.today).length || ''],
    ['msgs', 'message', 'Messages', 'front', () => { const n = (L().calls || []).filter(c => !c.done).length; return n ? '!' + n : ''; }], ['calls', 'phone', 'Calls & WhatsApp', 'front', () => { const n = (L().calls || []).filter(c => !c.done).length; return n ? '!' + n : ''; }]] },
  { k: 'doctor', label: 'Doctor', icon: 'stethoscope', items: [['desk', 'stethoscope', 'Consult desk', 'doc', qn], ['rxsetup', 'rx', 'Prescription sets', 'doc']] },
  { k: 'patients', label: 'Patients', icon: 'users', items: [['patients', 'users', 'Patient records', 'patients doc'], ['follow', 'repeat', 'Follow-ups', 'patients doc'], ['labs', 'chart', 'Lab reports & photos', 'patients doc']] },
  { k: 'ward', label: 'IPD & Daycare', icon: 'bed', items: [['ward', 'bed', 'Beds & admitted', 'front doc', () => (L().admissions || []).filter(a => a.status === 'in' && inBrX(a)).length || ''], ['admit', 'userPlus', 'Admit patient', 'front'], ['discharged', 'list', 'Discharged', 'front doc']] },
  { k: 'billing', label: 'Billing', icon: 'receipt', items: [['bills', 'receipt', 'Bills & receipts', 'billing'], ['counter', 'cart', 'Counter sale', 'billing'], ['packages', 'repeat', 'Packages & sittings', 'billing'], ['dues', 'wallet', 'Dues', 'billing', () => { const n = (L().dues || []).length; return n || ''; }],
    ['claims', 'umbrella', 'Insurance & TPA', 'billing', () => { const n = (L().claims || []).filter(c => ['query'].includes(c.status)).length; return n ? '!' + n : ''; }], ['close', 'lock', 'Day close', 'billing']] },
  { k: 'stock', label: 'Pharmacy & stock', icon: 'grid', items: [['stock', 'grid', 'Stock', 'billing', () => { const n = (L().stock || []).filter(i => i.qty <= i.min).length; return n ? '!' + n : ''; }]] },
  { k: 'accounts', label: 'Accounts', icon: 'wallet', items: [['money', 'trend', 'Collections', 'accounts'], ['exp', 'minusCircle', 'Expenses', 'accounts'], ['refs', 'share', 'Referral payouts', 'accounts'], ['ledger', 'list', 'Ledger & vouchers', 'accounts']] },
  { k: 'reports', items: [['reports', 'chart', 'Reports', 'reports doc']] },
  { k: 'admin', label: 'Administration', icon: 'shield', items: [['setup7', 'settings', 'Clinic setup & Masters', 'setup'], ['setup5', 'monitor', 'Overview (main computer)', 'setup'], ['staff', 'shield', 'Users & permissions', 'staff'], ['lan', 'network', 'Add another computer', 'staff'], ['offline', 'database', 'Computers & backups', 'staff'], ['import', 'upload', 'Bring old records', 'setup']] },
  { k: 'masters', label: 'Masters', icon: 'database', items: [['m3', 'database', 'All masters', 'setup'], ['doctors', 'doctor', 'Doctor master', 'setup doc'], ['prices', 'list', 'Service master', 'setup'], ['rates', 'rupee', 'Service charges', 'setup'],
    ['branches', 'pin', 'Branches', 'setup'], ['beds', 'bed', 'Beds & rooms', 'setup'], ['labfmt', 'chart', 'Lab test formats', 'setup'], ['lists', 'sliders', 'Lists & choices', 'setup'], ['setupfile', 'database', 'Setup file', 'setup']] },
  { k: 'setup', label: 'Settings', icon: 'settings', items: [['clinic', 'building', 'Clinic profile', 'setup'], ['wa', 'message', 'WhatsApp messages', 'setup'], ['waconnect', 'message', 'WhatsApp connect', 'setup'], ['print', 'printer', 'Print & letterhead', 'setup'], ['abdm', 'shield', 'ABDM / ABHA', 'setup'], ['addons', 'grid', 'Add-ons', 'setup']] },
];
const ITEMS = NAV.flatMap(m => m.items.map(i => ({ m, i })));
window.NAV_TREE = NAV; // the menu tree for Group permissions (screens/users.js)
const ALIAS = { adm: 'ward', pfile: 'patients' };
const modOf = id => (ITEMS.find(x => x.i[0] === (ALIAS[id] || id)) || {}).m;
const OPEN_KEY = 'cd.navOpen';
const navOpen = () => { try { return JSON.parse(localStorage.getItem(OPEN_KEY) || '{}'); } catch { return {}; } };
/** Can this person open a sidebar item? Owner: all. Doctor: 'doc' items. Staff: their permission areas. */
const rightsSee = id => { const R = L().rights || {}; const rs = [role(), ...(me().also || [])].filter(r => R[r]); if (!rs.length) return null; return rs.some(r => (R[r][id] || {}).v); }; // Masters › User rights
const sees = (who, id) => { const r = role(); if (r === 'owner' || who === 'all') return true; if (id && (me().menus || {})[id] === false) return false;
  if (id && r !== 'doctor') { const rv = rightsSee(id); if (rv !== null) return rv; } // hidden for this group / person (Group permissions)
  return who.split(' ').some(w => w === 'doc' ? r === 'doctor' : r !== 'doctor' && can(w)); };
const ROLE_NAME = { owner: 'Owner', doctor: 'Doctor', reception: 'Reception', nurse: 'Nurse', accounts: 'Accounts', admin: 'Admin', pharmacist: 'Pharmacist', lab: 'Lab technician' };
// Easy look (role homes, one job per screen) is the default since 0.8.0. The older sidebar look: /desk?classic=1
const CALM = !/classic=1/.test(location.search);
if (CALM && !document.querySelector('link[href*="calm.css"]')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="/desk/css/calm.css"><link rel="stylesheet" href="/desk/css/rolemenu.css">');
// Unslop look trial: ?unslop=1 (blue accent) or ?unslop=2 (one warm accent). Live look stays default.
const UNSLOP = (location.search.match(/unslop=(\d)/) || [])[1];
if (UNSLOP) {
  document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="/desk/css/unslop.css">');
  document.documentElement.classList.add('unslop'); if (UNSLOP === '2') document.documentElement.classList.add('warm');
  // Filler tags say nothing (everything is "Paid"/"Active"), so only problem tags stay visible.
  const FILLER = /^(Paid|Active|Sign active|In use today|PIN set|ABHA linked|Done)$/;
  const quiet = () => document.querySelectorAll('.tag.ok').forEach(t => { if (FILLER.test(t.textContent.trim())) t.style.display = 'none'; });
  new MutationObserver(quiet).observe(document.documentElement, { childList: true, subtree: true });
}
const HOME = CALM ? { reception: 'home', doctor: 'home', owner: 'home', nurse: 'home', accounts: 'home', admin: 'home', pharmacist: 'home', lab: 'home' } : {};
/** First screen for this person: their role's home if they can see it, else the first item they can see. */
const homeOf = () => { const h = HOME[role()]; if (h && allowed(h)) return h; return 'dash'; };
const role = () => me().role || 'reception';
const ADDON = { appt: 'appt', packages: 'packages', stock: 'stock', counter: 'stock', labs: 'labs', dues: 'dues', ward: 'ipd', admit: 'ipd', discharged: 'ipd', beds: 'ipd', claims: 'ins' };
const LICMOD = { ledger: 'accounts', branches: 'branches', abdm: 'abdm', appt: 'appt' };
const addonOff = id => (ADDON[id] && (L().boxes || {})['m_' + ADDON[id]] === false) || (LICMOD[id] && L().lic && !L().lic.mods.includes(LICMOD[id]));
const inBrX = a => !manyBr() || (a.br || branches()[0].id) === curBr();
window.CD_allowed = id => allowed(id);
window.CD_api = api; // for the browser tests
export const allowed = id => (id === 'dwait' ? allowed('desk') : false) || !(id === 'abdm' && !india()) && !addonOff(id) && ITEMS.some(x => x.i[0] === id && sees(x.i[3], x.i[0])) || ['pfile', 'home', 'more', 'mine', 'ppage', 'practice'].includes(id) || (id === 'mytime' && role() === 'doctor') || (id === 'whatweuse' && role() === 'owner') || (id === 'h1reg' && ['owner', 'pharmacist'].includes(role()) && !addonOff('stock')) || (id === 'labjob' && ['owner', 'doctor', 'lab', 'nurse'].includes(role()) && !addonOff('labs')) || (id === 'padset' && role() === 'doctor') || (id === 'forms' && ['owner', 'doctor'].includes(role())) || (id === 'labfmt' && role() === 'lab')
  || (id === 'adm' && (role() === 'doctor' || can('front') || can('billing'))) || (id === 'claim' && can('billing'))
  || (id === 'newp' && (role() !== 'doctor' || curJob() === 'reception') && can('front')) || (['line', 'callsE', 'vit'].includes(id) && can('front')) || (['paylo', 'duesE'].includes(id) && can('billing')) || id === 'find' || (['clinicd', 'lists33'].includes(id) && (role() === 'owner' || can('setup'))) || (id === 'video' && (['owner', 'doctor'].includes(role()) || can('front'))) || (id === 'pnl' && (role() === 'owner' || can('money'))) || (['credits', 'smsset'].includes(id) && role() === 'owner') || (['team', 'addst', 'stperson', 'statt', 'stlog'].includes(id) && (role() === 'owner' || can('staff'))) || (id === 'stpay' && (role() === 'owner' || (can('staff') && can('accounts')))) || ((id === 'setup5' || id === 'setup7') && (role() === 'owner' || can('setup') || can('staff'))) || (['padset', 'feerules', 'control', 'nabh'].includes(id) && (role() === 'owner' || can('setup'))) || (id === 'vendor' && !!L().vendor) || (id === 'classic' && ['owner', 'admin'].includes(role())) || (id === 'payq' && role() !== 'doctor' && can('billing')) || (id === 'settings' && role() === 'owner')
  // 0.9.37: sales return (pharmacy / billing), send to accountant (owner / accounts), pharmacy home for the owner
  || (id === 'salesret' && (role() === 'owner' || role() === 'pharmacist' || can('billing'))) || (id === 'acct37' && (role() === 'owner' || can('accounts'))) || (id === 'pharmhome37' && ['owner', 'pharmacist'].includes(role()));
const DST = { in: ['#22C55E', 'In clinic'], out: ['#F59E0B', 'Stepped out'], gone: ['#9CA3AF', 'On leave / gone'] };

function shell() {
  const L0 = L(); const r = role(); const d = doctor();
  document.body.className = r + (CALM ? ' calm' : '') + (api.online ? '' : ' off');
  if (CALM) calmHead();
  $('#brand').innerHTML = `${logoHtml(L0)}<div><b>${esc(L0.name || 'Clinic')}</b><span>${esc((L0.address || '').split(',').slice(-1)[0] || '')}</span></div>`;
  const op = navOpen(); const cur = modOf(S.screen);
  const link = ([id, ic, label, , badge], sub) => { const c = badge ? badge() : '';
    return `<a class="${(S.screen === id || ALIAS[S.screen] === id) ? 'on' : ''}${sub ? ' sub' : ''}" onclick="A.go('${id}')">${sub ? '' : icon(ic)}<span>${label}</span>${c ? (String(c)[0] === '!' ? `<em class="dot">${String(c).slice(1)}</em>` : `<em>${c}</em>`) : ''}</a>`; };
  $('#nav').innerHTML = `<button class="navsearch" onclick="A.palette()">${icon('search', 16)}<span>Search screens</span><kbd>Ctrl K</kbd></button>` + NAV.map(m => { const vis = m.items.filter(i => sees(i[3], i[0]) && !addonOff(i[0])); if (!vis.length) return '';
    if (!m.label || vis.length === 1) return link(vis[0]);
    const open = op[m.k] ?? (m === cur || ['front', 'doctor'].includes(m.k));
    const total = vis.reduce((n, i) => { const c = i[4] ? String(i[4]()) : ''; return c[0] === '!' ? n + Number(c.slice(1)) : n; }, 0);
    return `<div class="mod ${open ? 'open' : ''} ${m === cur ? 'cur' : ''}"><button class="modh" onclick="A.navToggle('${m.k}')">${icon(m.icon)}<span>${m.label}</span>${!open && total ? `<em class="dot">${total}</em>` : ''}<i class="chev">${icon('chevron', 14)}</i></button>
      <div class="modb">${vis.map(i => link(i, true)).join('')}</div></div>`; }).join('');
  const m = me(); $('#mename').textContent = m.name; $('#merole').textContent = ROLE_NAME[r] || r; $('#meav').textContent = initials(m.name);
  const [c, l] = DST[d.status] || DST.in;
  const many = doctors().length > 1 && r !== 'doctor';
  const brPill = manyBr() ? `<div class="dwrap brwrap"><button class="pill" ${me().br ? 'disabled title="You work in this branch"' : `onclick="A.set('brMenu',${!S.brMenu})"`}>${icon('pin', 14)} ${esc(branch().name || 'Branch')}${me().br ? '' : ' ▾'}</button>
    ${S.brMenu ? `<div class="menu"><div class="mh">Show branch</div>${branches().map(b => `<button class="${b.id === curBr() ? 'on' : ''}" onclick="A.pickBr('${b.id}')">${esc(b.name)} <span class="sm" style="margin-left:auto">${esc(b.prefix)}</span></button>`).join('')}</div>` : ''}</div>` : '';
  const langSeg = `<div class="dwrap"><div class="pill langseg" style="gap:0;padding:3px"><button style="all:unset;cursor:pointer;padding:4px 10px;border-radius:999px;${curLang() === 'hl' ? 'background:#1f2937;color:#fff' : ''}" onclick="A.lang('hl')">Hinglish</button><button style="all:unset;cursor:pointer;padding:4px 10px;border-radius:999px;${curLang() === 'en' ? 'background:#1f2937;color:#fff' : ''}" onclick="A.lang('en')">English</button></div></div>`;
  $('#pills').innerHTML = langSeg + brPill + `<div class="dwrap"><button class="pill" onclick="A.set('docMenu',${!S.docMenu})"><b style="background:${c}"></b>${esc(d.short || d.name)} <span class="sm" style="display:inline">· ${l}${d.out ? ' till ' + hm(d.out.until) : ''}</span> ▾</button>
    ${S.docMenu ? `<div class="menu">${many ? `<div class="mh">Show queue of</div>${doctors().map(x => { const [cc] = DST[x.status] || DST.in; const n = todayVisits().filter(v => v.doc === x.id && v.status === 'waiting').length; return `<button class="${x.id === d.id ? 'on' : ''}" onclick="A.pickDoc('${x.id}')"><b style="background:${cc}"></b>${esc(x.name)} <span class="sm" style="margin-left:auto">${x.prefix}- · ${n} waiting</span></button>`; }).join('')}<div class="mh">${esc(d.short || d.name)} is</div>` : ''}<button onclick="A.doc('in')"><b style="background:#22C55E"></b>In clinic</button><button onclick="A.doc('out',15)"><b style="background:#F59E0B"></b>Stepped out · 15 min · tell waiting patients</button><button onclick="A.doc('out',30)"><b style="background:#F59E0B"></b>Stepped out · 30 min</button><button onclick="A.doc('later')"><b style="background:#F59E0B"></b>Running late</button><button onclick="A.doc('gone')"><b style="background:#9CA3AF"></b>Gone for the day</button></div>` : ''}</div>`;
  $('#net').innerHTML = api.online ? '<span class="dot" style="background:#22C55E"></span>Connected · saved' : '<span class="dot" style="background:#F59E0B"></span>Server not reachable — retrying';
}

// feedback 21 Nov: 'back' goes to the previous page, not always Home
window.A.back = () => { if (S.navd > 0) { S.navd--; history.back(); } else A.go('home'); };
window.A.lang = l => { setLang(l); R.draw(); };
function calmHead() {
  const L0 = L(); const d = doctor(); const m = me(); const [c, l] = DST[d.status] || DST.in;
  const CH = $('#chead'); const chHtml = `${menuDots()}<span class="cname" onclick="A.go('home')">${L0.logoImg ? `<span class="clogo" style="background:#fff;overflow:hidden;padding:0"><img src="${esc(L0.logoImg)}" alt="" style="width:100%;height:100%;object-fit:contain"></span>` : `<span class="clogo ob"><img src="/desk/img/okaybridge.svg" alt="OkayBridge"></span>`}${esc(L0.name || 'Clinic')}</span>
    <span class="sp"></span><span class="net" style="font-size:14px">${api.online ? '' : '<span class="dot" style="background:#F59E0B"></span>Server not reachable'}</span>
    <div class="langseg" style="display:inline-flex;gap:2px;border:1px solid var(--line,#E5E0D6);border-radius:999px;padding:3px;margin-right:10px;font-size:13px;background:#fff"><button style="all:unset;cursor:pointer;padding:4px 10px;border-radius:999px;${curLang() === 'hl' ? 'background:#1f2937;color:#fff' : ''}" onclick="A.lang('hl')">Hinglish</button><button style="all:unset;cursor:pointer;padding:4px 10px;border-radius:999px;${curLang() === 'en' ? 'background:#1f2937;color:#fff' : ''}" onclick="A.lang('en')">English</button></div>
    <div class="dwrap"><button class="dpill" style="color:${d.status === 'in' ? 'var(--ok)' : 'var(--warn)'}" onclick="A.set('docMenu',${!S.docMenu})"><b style="background:${c}"></b>${esc(d.short || d.name)} · ${l}${d.out ? ' till ' + hm(d.out.until) : ''} ▾</button>
    ${S.docMenu ? `<div class="menu"><button onclick="A.doc('in')"><b style="background:#22C55E"></b>In clinic</button><button onclick="A.doc('out',15)"><b style="background:#F59E0B"></b>Stepped out · 15 min · tell waiting patients</button><button onclick="A.doc('out',30)"><b style="background:#F59E0B"></b>Stepped out · 30 min</button><button onclick="A.doc('later')"><b style="background:#F59E0B"></b>Running late</button><button onclick="A.doc('gone')"><b style="background:#9CA3AF"></b>Gone for the day</button></div>` : ''}</div>
    <div class="dwrap"><button class="meav" title="${esc(m.name)}" aria-label="${H('My account', 'Mera account')}" onclick="A.set('meMenu',${!S.meMenu})">${esc(initials(m.name || '?'))}</button>
    ${S.meMenu ? `<div class="menu memenu"><div class="mehd"><b>${esc(m.name)}</b><small>${esc(role()[0].toUpperCase() + role().slice(1))}</small></div>
      <button onclick="A.set('meMenu',false);A.rmGo('mine')">${H('My settings · language, PIN', 'Meri settings · bhasha, PIN')}</button>
      ${['owner', 'admin'].includes(role()) ? `<button onclick="A.set('meMenu',false);A.go('settings')">${H('Clinic settings', 'Clinic settings')}</button>` : ''}
      <button class="out" onclick="A.logout()">${H('Sign out', 'Sign out')}</button></div>` : ''}</div>`; if (CH._last !== chHtml || !CH.firstChild) { CH.innerHTML = chHtml; CH._last = chHtml; } // 30 Nov 2026: top bar = clinic on the left; doctor status + one account button on the right
}

/** Keep the cursor where it was when the screen is redrawn (new data arrives every few seconds). */
function keepFocus(fn) {
  const a = document.activeElement; const id = a && a.id; const sel = id && a.selectionStart != null ? [a.selectionStart, a.selectionEnd] : null;
  fn();
  if (id) { const n = document.getElementById(id); if (n && n !== document.activeElement) { n.focus(); if (sel && n.setSelectionRange) try { n.setSelectionRange(...sel); } catch { } } }
}

R.draw = function draw() {
  keepFocus(() => {
    if (api.sid && !api.state && api.online !== false) { // 1 Dec 2026: already signed in → a calm logo screen while the data comes, never the login page for a moment
      helpButton(false); mountRoleMenu(false); ownerBar(false); document.body.className = 'signin' + (CALM ? ' calm' : '');
      $('#body').innerHTML = '<div style="min-height:70vh;display:grid;place-items:center"><img src="/desk/img/okaybridge.svg" alt="OkayBridge" style="width:56px;height:56px;opacity:.9;animation:cdpulse 1.2s ease-in-out infinite"></div><style>@keyframes cdpulse{50%{opacity:.35}}</style>';
      $('#modal').className = ''; $('#modal').innerHTML = ''; return; }
    if (!api.sid || !api.state) {
      // a new installation: nobody can sign in yet → the first setup instead of the sign-in page
      if (S.first === undefined) { S.first = null; api.post({ action: 'first_status' }).then(r => { S.first = !!(r && r.needed); S.here = r && r.here || null; S.brand = r && r.brand || null; S.hqUrlDefault = (r && r.hqUrl) || ''; if (S.first) { try { localStorage.removeItem('cd.users'); localStorage.removeItem('cd.device'); } catch { } } draw(); }).catch(() => { S.first = false; }); }
      helpButton(false); mountRoleMenu(false);
      if (S.first) { document.body.className = 'w7mode'; let h0 = ''; try { h0 = w7FirstView(); } catch (e) { console.error(e); h0 = firstView(); } $('#body').innerHTML = h0; $('#modal').className = ''; $('#modal').innerHTML = ''; return; }
      document.body.className = V4 ? 'm3mode signin4 signin5' : 'signin' + (CALM ? ' calm' : ''); ownerBar(false); $('#body').innerHTML = loginView(); A.mountLoginMesh(); $('#modal').className = ''; $('#modal').innerHTML = ''; return; }
    // first sign-in with the slip's password: set your own password + PIN before anything else (Setup v4)
    // 0.9.15: the admin is joining this computer (signed in for a moment): stay on the join steps
    if (joinActive()) { mountRoleMenu(false); ownerBar(false); document.body.className = 'm3mode signin4'; $('#body').innerHTML = joinView(); $('#modal').className = ''; $('#modal').innerHTML = ''; return; }
    if (api.state.me && api.state.me.mustChange) { mountRoleMenu(false); document.body.className = 'm3mode signin4 signin5'; $('#body').innerHTML = firstSigninView(); $('#modal').className = ''; $('#modal').innerHTML = ''; return; }
    // Setup v4: until the 5 setup steps are done, the owner lands on Clinic setup (once per start; they can still look around)
    if (!S.setupShown && api.state.me.role === 'owner' && !S.asOwner && !ONLINE_SITE()) { S.setupShown = true; const sd = (L().setupDone) || {}; if (!setupComplete()) { S.w7 = null; S.screen = 'setup7'; } } // 23 Nov: after setup, the owner opens straight on the dashboard (Overview stays in the menu)
    if (window.applyBranchRates) window.applyBranchRates(); // this branch's rates on every bill
    if (!S.screen || !allowed(S.screen)) S.screen = homeOf();
    // Masters workspace (v3): full window, the way Tally / hospital software looks
    ownerBar(!CALM && S.screen !== 'setup5' && S.screen !== 'setup7'); helpButton(false); // 30 Nov 2026: Help is in the side menu, no floating button
    // 0.9.38 (Alok 29 Nov: "two different screens"): Masters, All masters and Clinic setup open inside the same app (menu and top bar stay), in the gold look.
    //  Only the very first setup of a new clinic keeps its own full window.
    const EMB = { setup7: [w7View, 'Clinic Desk HQ link'], setup5: [s5View, 'Clinic setup'], m3: [m3View, 'Masters'] };
    if (S.screen === 'setup7' && ONLINE_SITE() && (S.w7 || {}).mode !== 'masters') { S.w7 = null; S.screen = 'settings'; } // 30 Nov (Alok): the website never shows the setup wizard — clinics are made in HQ, changes go in Settings
    { const r1 = oneRoute(S.screen, setupComplete()); if (r1 !== S.screen) S.screen = allowed(r1) ? r1 : (allowed(S.screen) && !EMB[S.screen] ? S.screen : homeOf()); } // 0.9.40: doubles too; a role that cannot open the kept screen keeps its own
    if (EMB[S.screen] && !(S.screen === 'setup7' && !setupComplete())) { shell(); mountRoleMenu(CALM); document.body.classList.add('emb37');
      let h = ''; try { h = EMB[S.screen][0](); } catch (e) { console.error(e); h = `<div class="note">This screen hit a problem: ${esc(e.message)}. Other screens still work.</div>`; }
      $('#title').innerHTML = esc(EMB[S.screen][1]); $('#subtitle').textContent = '';
      $('#body').innerHTML = licBanner() + `<div style="padding:18px 24px 0"><button class="cback" onclick="A.go('settings')">← ${H('Settings', 'Settings')}</button></div><div class="emb37w emb-${S.screen}">${h}</div>`;
      let mh = ''; try { mh = S.modal && MODALS[S.modal[0]] ? MODALS[S.modal[0]](S.modal[1]) : ''; } catch (e) { console.error(e); } $('#modal').innerHTML = mh; $('#modal').className = mh ? 'on' : ''; return; }
    if (['setup7', 'setup5', 'm3'].includes(S.screen)) mountRoleMenu(false);
    if (S.screen === 'setup7') { document.body.className = 'w7mode'; let h7 = ''; try { h7 = w7View(); } catch (e) { console.error(e); window.dispatchEvent(new ErrorEvent('error', { message: 'setup7: ' + e.message, error: e })); S.w7 = null; h7 = `<div class="w7r"><div style="padding:60px;max-width:640px"><h1>Is screen mein gadbad aa gayi</h1><p class="sub">Gadbad apne aap Clinic Desk ko bhej di gayi hai. Baaki app chal raha hai.</p><button class="b p" onclick="A.w7Exit()">Desk par wapas</button></div></div>`; } $('#body').innerHTML = h7; $('#modal').innerHTML = ''; $('#modal').className = ''; return; }
    if (S.screen === 'setup5') { document.body.className = 's5mode'; $('#body').innerHTML = s5View(); $('#modal').innerHTML = ''; $('#modal').className = ''; return; }
    if (S.screen === 'm3') { document.body.className = 'm3mode'; $('#body').innerHTML = m3View(); let mh = ''; try { mh = S.modal ? MODALS[S.modal[0]](S.modal[1]) : ''; } catch (e) { console.error(e); } $('#modal').innerHTML = mh; $('#modal').className = mh ? 'on' : ''; return; }
    shell(); mountRoleMenu(CALM);
    const f = SCREENS[S.screen]; let t = '', sub = '', html = '';
    try { [t, sub, html] = f(); } catch (e) { console.error(e); html = `<div class="note">This screen hit a problem: ${esc(e.message)}. Other screens still work.</div>`; }
    const md = modOf(S.screen); $('#title').innerHTML = (md && md.label && !CALM ? `<span class="crumb">${md.label}</span>` : '') + esc(t); $('#subtitle').textContent = sub || '';
    if (CALM && !['home', 'newp', 'addst', 'reports', 'msgs'].includes(S.screen) && !String(html).startsWith('<!--bare-->')) html = `<div class="cwrap ${['opd', 'line', 'team', 'desk', 'dwait', 'bills', 'reports', 'appt', 'patients', 'pfile', 'money', 'staff', 'prices', 'doctors', 'stperson', 'statt', 'stpay', 'stlog', 'settings', 'clinicd', 'print', 'lists33', 'video', 'pnl', 'labjob', 'credits', 'smsset'].includes(S.screen) ? 'wide' : ''}"><div style="display:flex;gap:18px"><button class="cback" onclick="A.back()">← ${H('Back', 'Wapas')}</button>${S.navd > 1 ? `<button class="cback" onclick="A.go('home')">⌂ Home</button>` : ''}</div><div class="ctitle"><h1>${esc(t)}</h1><span class="sub">${esc(sub || '')}</span></div>${html}</div>`;
    const noDoc = manyBr() && !L().doctors.some(d => d.br === curBr()) ? `<div class="note" style="margin-bottom:12px">No doctor works in <b>${esc(branch().name)}</b> yet. ${role() === 'owner' ? `<button class="link" onclick="A.go('branches')">Set who works where</button>` : 'Ask the owner to set it in Settings → Branches.'}</div>` : '';
    // 30 Nov 2026 (Alok: "the screen blinks by itself"): a check every 3 s used to rebuild the whole screen and replay the card
    // animations. Now: nothing is touched when the screen looks the same, and a refresh of the same screen never animates.
    { const bodyHtml = licBanner() + noDoc + (api.online ? '' : `<div class="offbar">${/(^|\.)okaybridge\.com$/i.test(location.hostname) && !window.cdDesk ? H('No reply from Clinic Desk for a few seconds. Check the internet — it reconnects by itself.', 'Clinic Desk se kuch second jawab nahi aaya. Internet check kariye — apne aap jud jaayega.') : 'The clinic server is not answering. Changes you make now will fail — check that the "Clinic Desk" window is open on the server computer. Retrying every 3 seconds.'}</div>`) + html;
      const B = $('#body'); const same = B.dataset.scr === S.screen; document.body.classList.toggle('noanim', same);
      if (!(same && B._last === bodyHtml)) { B.innerHTML = bodyHtml; B._last = bodyHtml; B.dataset.scr = S.screen; } }
    let mh = ''; try { mh = S.modal ? MODALS[S.modal[0]](S.modal[1]) : ''; } catch (e) { console.error(e); }
    { const M = $('#modal'); if (M._last !== mh || (mh && !M.firstChild) || (!mh && M.firstChild)) { M.innerHTML = mh; M._last = mh; } M.className = mh ? 'on' : ''; }
    try { applyDismiss(); } catch (e) { console.error(e); }
  });
};

/* ---------------- actions available to every screen (window.A) ---------------- */
api.docOf = () => curDocId();
// 0.9.40: an action on a visit (send in, arrived, vitals …) goes to that visit's own doctor, not the one in the top bar
api.docOfKey = k => { if (!k) return ''; const v = (L().visits || []).find(x => x.k === k); return (v && v.doc) || ''; };
api.brOf = () => (manyBr() ? curBr() : undefined);
window.A.lockNote = msg => toast(msg); // 30 Nov 2026: locked home cards say why
const A = Object.assign(window.A, {
  /** Switch which doctor's queue is on screen (reception/owner with several doctors). */
  pickDoc(id) { pickDoc(id); delete S.f.items; S.sel = null; S.docMenu = false; R.draw(); },
  /** Switch branch: queue, bills, money and day close show that branch only. */
  pickBr(id) { pickBr(id); pickDoc(''); delete S.f.items; S.sel = null; S.brMenu = false; R.draw(); },
  go: (s, x) => go(s, x),
  set: (k, v) => { S[k] = v === 'true' ? true : v === 'false' ? false : v; R.draw(); },
  field: (k, v, redraw) => { S.f[k] = v; if (redraw) R.draw(); },
  modal: (name, arg) => { S.modal = name ? [name, arg] : null; R.draw(); },
  /** Run a server action with a friendly message; the screen redraws with the new data. */
  async run(action, fields, okMsg) {
    // 0.9.44 break test: a second press of the same button while the first is still saving does nothing
    const key = action + '|' + (() => { try { return JSON.stringify(fields || {}); } catch { return Math.random(); } })(); const busy = A._busy || (A._busy = new Set());
    if (busy.has(key)) return null; busy.add(key);
    try { const r = await api.act(action, fields); if (okMsg) toast(typeof okMsg === 'function' ? okMsg(r) : okMsg); return r; }
    catch (e) { toast(e.message, true); return null; }
    finally { busy.delete(key); }
  },
  /** Print / PDF the table on this screen (reports, collections, expenses) with the clinic header. */
  printScreen() { const t = $('#title').innerText.replace(/\n/g, ' · '); const tables = [...document.querySelectorAll('#body table')]; if (!tables.length) { toast('Nothing to print here.', true); return; }
    printOut(headHtml(`<b style="font-size:1.2em">${esc(t)}</b><span class="sm">${esc($('#subtitle').innerText)}</span>`) + tables.map(x => x.outerHTML).join('<br>'), 'doc', t); },
  navToggle(k) { const o = navOpen(); const m = NAV.find(x => x.k === k); const now = o[k] ?? (m === modOf(S.screen) || ['front', 'doctor'].includes(k)); o[k] = !now; try { localStorage.setItem(OPEN_KEY, JSON.stringify(o)); } catch { } R.draw(); },
  /** Ctrl+K: type any screen's name and press Enter. */
  palette() { S.pal = ''; S.palI = 0; A.modal('palette'); setTimeout(() => $('#palq') && $('#palq').focus()); },
  palGo(id) { S.modal = null; go(id); },
  doc: async (st, mins) => { S.docMenu = false; const d = doctor();
    if (st === 'in') await A.run('v8_in', {}, 'Doctor is in. Waiting patients were told.');
    else if (st === 'out') await A.run('v8_out', { mins, reason: 'Stepped out' }, r => `Stepped out for ${mins} min${r.told ? ` · ${r.told} patients told` : ''}.`);
    else await A.run('v8_docstatus', { status: st }, `${d.name}: status changed.`); },
});

/* ---------------- keys ---------------- */
document.addEventListener('keydown', e => {
  if (!api.state) return;
  if (e.key === 'F3' && CALM) { e.preventDefault(); A.ask(); return; }
  if (e.key === 'F2' && (role() !== 'doctor' || curJob() === 'reception') && can('front')) { e.preventDefault(); if (CALM) { A.wReset(); go('newp'); } else { go('reg', { pick: null, newOn: '', regOpen: false, given: null, q: '' }); setTimeout(() => $('#find') && $('#find').focus()); } }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); CALM ? focusFind() : A.palette(); }
  if (e.key === 'F10' && window.A.primary) { e.preventDefault(); window.A.primary(); }
  // 30 Nov 2026: on the doctor's Today, Enter = continue / call the next patient (never while typing or in a popup)
  if (e.key === 'Enter' && S.screen === 'home' && !S.modal && window.A.primary && !e.repeat && !['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes((document.activeElement || {}).tagName)) { e.preventDefault(); window.A.primary(); }
  if (e.key === 'Escape') { if (S.modal) A.modal(null); else if (CALM && S.screen !== 'home') go('home'); else if (S.pick || S.regOpen) { S.pick = null; S.newOn = ''; S.regOpen = false; R.draw(); } else if (S.docMenu) A.set('docMenu', false); }
});
document.addEventListener('click', e => { if ((S.docMenu || S.brMenu) && !(e.composedPath ? e.composedPath() : []).some(n => n && n.classList && n.classList.contains('dwrap')) && !e.target.closest('.dwrap')) { S.docMenu = false; S.brMenu = false; R.draw(); } });
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (h && h !== S.screen && SCREENS[h]) { S.screen = h; R.draw(); } });

S.screen = location.hash.slice(1);
api.onChange(() => R.draw());
startHqBar(); // 0.9.45
/* Idle sign-out (Group permissions / User master): after N minutes without a key or click, the person is signed out. */
let _idleAt = Date.now(); for (const ev of ['mousemove', 'keydown', 'click', 'wheel']) document.addEventListener(ev, () => { _idleAt = Date.now(); }, { passive: true });
setInterval(() => { const m = (me().lim || {}).idle || 0; if (api.sid && m > 0 && Date.now() - _idleAt > m * 60000) { _idleAt = Date.now(); api.logout(); toast(`Signed out after ${m} idle minutes.`); } }, 20000);
api.start(); R.draw();
document.title = 'OkayBridge · Clinic Desk';
export { dayLong, todayVisits };

// New version on the server (it restarted): reload this page by itself, so everyone sees the new screens without F5.
{ let boot = ''; setInterval(async () => { try { const r = await (await fetch('/health', { cache: 'no-store' })).json(); if (!r.boot) return; if (boot && r.boot !== boot) location.reload(); boot = r.boot; } catch { } }, 8000); }

/* 1 Dec 2026 (Alok): suggestion lists open only after 2 letters are typed — never the whole list on a click */
document.addEventListener('input', e => { const t = e.target; if (t && t.dataset && t.dataset.list) { if (t.value.trim().length >= 2) t.setAttribute('list', t.dataset.list); else t.removeAttribute('list'); } }, true);
