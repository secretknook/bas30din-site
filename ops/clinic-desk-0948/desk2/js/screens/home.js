/**
 * Calm homes (approved v3 rules): each role opens on a home with big boxes; one box = one job; "← Home".
 * Reception's "New patient" is a 4-step guide anyone can follow: mobile → who → why → payment → token.
 * Design: web/design/reception-easy (mockup) · docs/03-design/information-architecture.md
 */
import { S, SCREENS, MODALS, A, draw, go, inp, chips, soon } from '../core.js';
import { api } from '../api.js';
import { allDoctors as doctorsAll, curDocId, doctors as docsHere, qWaiting, qCabins, qDone, qAllDocs, qDocId, pickQ, staffQ, docOf } from '../data.js';
import { L, T, clock, me, doctor, patient, payState, todayVisits, rxOf, waitMin, findPeople, familyOf, visitsOf, lastVisit, freeTill, billsOf, money, can, cashDays } from '../data.js';
import { $, esc, rs, hm, digits, fmtPhone, initials, SEX, dayText, dayLong, toast, qrSvg, upiLink } from '../util.js';
import { payFields } from '../pay.js';
import { H } from '../lang.js';
import { jobName } from '../jobs.js';
import { icon } from '../icons.js';
import { curJob } from '../rolemenu.js';
import { moneyBox, moneyBody, mbCalc, mbReset } from '../moneybox.js';
import { printOpd } from '../opdprint.js';
/* 0.9.40: reception / nurse / owner screens here show every doctor's patients (or the doctor picked on the chips); a doctor sees only their own. */
const waiting = qWaiting, done = qDone; const inCabin = () => qCabins()[0] || null;
const dn_ = v => { const d = docOf(v); return d.short || d.name; };
/** Doctor chips for the queue screens: All · one per doctor, with waiting counts. Hidden with one doctor or for a doctor. */
const qChips = () => !staffQ() ? '' : `<div class="seg" style="margin-bottom:14px">${[['', H('All doctors', 'Sab doctor')], ...docsHere().map(d => [d.id, d.short || d.name])].map(([id, l]) => { const n = todayVisits().filter(v => (!id || v.doc === id) && v.status === 'waiting' && !v.held).length;
  return `<button class="${qDocId() === id ? 'on' : ''}" onclick="A.qPick('${id}')">${esc(l)} ${n}</button>`; }).join('')}</div>`;
A.qPick = id => { pickQ(id); draw(); };
A.printOpd = k => printOpd(k);

const role = () => me().role || 'reception';
const nm = v => (patient(v.pid) || {}).name || 'Patient';
const unpaid = () => todayVisits().filter(v => ['later', 'none'].includes(payState(v).s) && !['left'].includes(v.status));

/* ================= Homes =================
   Each role sees only its own work (Alok, 20 Nov 2026: "for each one different things matter").
   A box shows only when this person may open it (same permissions as the server) and its add-on is on. */
const HOMES = { reception: recHome, doctor: docHome5, owner: ownerHome, nurse: nurseHome, accounts: accHome, admin: adminHome, pharmacist: pharmHome, lab: labHome };
/* 0.9.15: a person with several jobs gets one tab per job on the home (Reception · Pharmacy · Accounts); the last tab used is remembered on this computer */
SCREENS.home = () => { // 23 Nov 2026: the job is picked in the side menu ("Mera kaam"); menu and home always match
  const j = curJob(); const N = window.HOME37 || {}; return (N[j] || HOMES[j] || HOMES[role()] || recHome)(); }; // 0.9.37: owner, doctor, pharmacist homes from homes37.js (M1–M3)
A.homeJob = j => { S.homeJob = j; try { localStorage.setItem('cd.homeJob.' + me().phone, j + '|' + T()); } catch { } draw(); };
const ok = id => !window.CD_allowed || window.CD_allowed(id);
const tiles = list => `<div class="tiles">${list.filter(x => x && ok(x[0])).map(([k, i, t, s, bg, fg]) => `<button class="tile2" onclick="A.go('${k}')"><span class="ic" style="background:${bg};color:${fg}">${i}</span><b>${t}</b><span>${s}</span></button>`).join('')}</div>`;
/** "Other work": a calm card with icon tiles (not a cloud of pills). "Everything else" sits as a link in the corner; 'find' becomes a search bar. */
const MIC = { find: 'search', tv: 'monitor', line: 'queue', appt: 'calendar', patients: 'users', follow: 'repeat', bills: 'receipt', counter: 'cart', admit: 'bed', close: 'lock', labs: 'list', money: 'wallet', reports: 'chart', refs: 'share', settings: 'settings', import: 'upload', branches: 'building', desk: 'stethoscope', ward: 'bed', exp: 'rupee', offline: 'database' };
/** What each extra task means today (a small live number makes the row worth reading). */
const MSUB = {
  appt: () => { const n = (L().appts || []).filter(a => a.date === T()).length; return n ? [n, H('today', 'aaj')] : [0, H('none today', 'aaj koi nahi')]; },
  follow: () => { const n = (L().rx || []).filter(r => r.follow === T()).length; return n ? [n, H('due today', 'aaj aane hain')] : [0, H('none today', 'aaj koi nahi')]; },
  line: () => [waiting().length, H('waiting', 'ruke hain')],
  bills: () => [0, H('reprint, refund', 'dobara print, wapas')], counter: () => [0, H('sell medicine', 'bina parchi dawai')], admit: () => [0, H('IPD bed', 'bed do')],
  close: () => [0, H('count the cash', 'cash milao')], tv: () => [0, H('for the waiting room', 'waiting room ke liye')],
};
/** Other work. Three looks to try (?more=a|b|c, kept per computer): a = grouped list, b = bottom dock, c = one "Aur kaam" button that opens a side sheet. */
const MGRP = { bills: 'm', counter: 'm', close: 'm', money: 'm', exp: 'm', refs: 'm', reports: 'm' };
const moreStyle = () => { const q = (location.search.match(/more=([abc])/) || [])[1]; try { if (q) localStorage.setItem('cd.more', q); return q || localStorage.getItem('cd.more') || 'a'; } catch { return q || 'a'; } };
const mlab = x => String(x).replace(/^[^A-Za-z0-9]+\s*/u, '');
const mact = k => k === 'tv' ? 'A.tvOpen()' : `A.go('${k}')`;
const mrow = (k, x) => { const m = MSUB[k] ? MSUB[k]() : [0, '']; return `<button class="mrow" onclick="${mact(k)}"><span class="mi">${icon(MIC[k] || 'grid', 20)}</span><b>${mlab(x)}</b><span class="g">${esc(m[1] || '')}</span>${m[0] ? `<span class="mn">${m[0]}</span>` : ''}<span class="ch">›</span></button>`; };
const mini = (label, list) => { const l = list.filter(([k]) => k === 'tv' || ok(k)); if (!l.length) return '';
  const t = l.filter(([k]) => k !== 'more' && k !== 'find'); const st = moreStyle();
  if (st === 'b') return `<div class="dock">${t.slice(0, 7).map(([k, x]) => { const n = (MSUB[k] ? MSUB[k]() : [0])[0]; return `<button onclick="${mact(k)}">${icon(MIC[k] || 'grid', 22)}${n ? `<i>${n}</i>` : ''}<span>${mlab(x)}</span></button>`; }).join('')}<button onclick="A.go('more')">${icon('grid', 22)}<span>${H('More', 'Baaki sab')}</span></button></div><div style="height:70px"></div>`;
  if (st === 'c') return `<div style="display:flex;justify-content:center"><button class="morebtn" onclick="A.set('moreOpen',${!S.moreOpen})">${icon('grid', 18)} ${H('Other work', 'Aur kaam')} <span class="hint">${t.length}</span></button></div>
    ${S.moreOpen ? `<div class="sheetbg" onclick="A.set('moreOpen',false)"></div><div class="sheet"><div class="morehead"><b>${H('Other work', 'Aur kaam')}</b><button class="link" onclick="A.set('moreOpen',false)">${H('Close', 'Band karo')}</button></div>${t.map(([k, x]) => mrow(k, x)).join('')}<button class="mrow" onclick="A.go('more')"><span class="mi">${icon('grid', 20)}</span><b>${H('Everything else', 'Baaki sab')}</b><span class="g"></span><span class="ch">›</span></button></div>` : ''}`;
  // a: say each task the way the person thinks of it ("Aaj ke appointment dekho"), in three groups, today's number first
  const rows = t.map(([k, x]) => ({ k, x, T: MTASK[k] || [mlab(x), mlab(x), '', '', 'o'], n: (MSUB[k] ? MSUB[k]() : [0])[0] }));
  const grp = [['p', H('For patients', 'Patient ke liye')], ['m', H('For money', 'Paise ke liye')], ['o', H('Sometimes', 'Kabhi-kabhi')]].map(([g, h]) => [h, rows.filter(r => r.T[4] === g).sort((a, b) => (b.n ? 1 : 0) - (a.n ? 1 : 0))]).filter(([, r]) => r.length);
  return `<div class="mtask"><div class="mth">${H('What do you want to do?', 'Aur kya karna hai?')}</div><div class="mtgrid" style="grid-template-columns:repeat(${grp.length},1fr)">${grp.map(([h, r]) => `<div class="mtcol"><div class="mtg">${h}</div>${r.map(({ k, T: tk, n }) => `<button class="mtrow" onclick="${mact(k)}"><span class="mi">${icon(MIC[k] || 'grid', 20)}</span><span class="g"><b>${H(tk[0], tk[1])}</b><span>${n ? `<em>${n} ${H(tk[5] || 'today', tk[6] || 'aaj')}</em> · ` : ''}${H(tk[2], tk[3])}</span></span><span class="ch">›</span></button>`).join('')}</div>`).join('')}</div>
    <button class="mtall" onclick="A.go('more')">${icon('grid', 18)} ${H('Can’t find it? See every screen', 'Yahan nahi mila? Saari screens dekho')} →</button></div>`; };
/** Each extra task in plain words: [English, Hinglish, what it is (en), (hl), group p/m/o, number word (en), (hl)]. */
const MTASK = {
  appt: ['See appointments', 'Appointment dekho', 'who is booked, book new', 'kaun book hai, naya book', 'p'],
  follow: ['Call follow-up patients', 'Follow-up walon ko yaad dilao', 'who should come back', 'jinko dobara aana hai', 'p', 'due today', 'aaj aane hain'],
  line: ['See the full queue', 'Poori line dekho', 'who is next, send in', 'kaun agla, andar bhejo', 'p', 'waiting', 'ruke hain'],
  labs: ['Add a lab report', 'Lab report jodo', 'reports and photos of a patient', 'patient ki report ya photo', 'p'],
  admit: ['Admit a patient', 'Patient bharti karo', 'give a bed (IPD)', 'bed do (IPD)', 'o'],
  bills: ['Reprint a bill or refund', 'Bill dobara do ya paisa wapas', 'old bills of today and before', 'aaj aur pehle ke bill', 'm'],
  counter: ['Sell medicine', 'Dawai becho', 'without a prescription', 'bina parchi ke', 'm'],
  close: ['Close the day', 'Din band karo', 'count cash, print the day report', 'cash milao, din ki report', 'm'],
  money: ['See money', 'Paisa dekho', 'today and this month', 'aaj aur is mahine', 'm'],
  reports: ['Reports', 'Reports', 'Patients, money, dues', 'Patients, paisa, udhaar', 'm'],
  refs: ['Referral payouts', 'Referral ka paisa', 'doctors who sent patients', 'jin doctors ne patient bheje', 'm'],
  exp: ['Write an expense', 'Kharcha likho', 'rent, salary, supplies', 'kiraya, salary, saamaan', 'm'],
  tv: ['Show the queue on TV', 'TV pe line dikhao', 'for the waiting room', 'waiting room ke liye', 'o'],
  desk: ['Open doctor desk', 'Doctor desk kholo', 'prescriptions', 'parchi likho', 'p'], ward: ['Ward', 'Ward dekho', 'admitted patients', 'bharti patient', 'p'],
  settings: ['Clinic settings', 'Clinic settings', 'name, fees, timings', 'naam, fees, timing', 'o'], import: ['Import old patients', 'Purane patient laao', 'from Excel', 'Excel se', 'o'],
  branches: ['Branches', 'Branch', 'other centres', 'doosre centre', 'o'], offline: ['Backups & computers', 'Backup aur computer', 'keep data safe', 'data safe rakho', 'o'],
};
export const nowCard = ([ic, txt, btn, on]) => `<div class="card now"><div class="ic">${ic}</div><div style="flex:1"><div class="k">${H('What to do now', 'Abhi kya karna hai')}</div><div class="v">${esc(txt)}</div></div>${btn ? `<button class="btn" onclick="${on}">${btn}</button>` : ''}</div>`;
const todayLine = (extra = '') => `<p class="today">${H('Today', 'Aaj')}: ${done().length} ${H('seen', 'dekhe')} · ${waiting().length} ${H('waiting', 'line mein')}${extra}</p>`;
const admitted = () => (L().admissions || []).filter(a => a.status === 'in');
const openClaims = () => (L().claims || []).filter(c => c.status !== 'settled' && c.status !== 'rejected');
const callsOpen = () => (L().calls || []).filter(c => !c.done);

function nextAction() {
  const w = waiting().filter(v => v.status === 'waiting'); const up = can('billing') ? unpaid() : [];
  if (qAllDocs()) { // 0.9.40 every doctor: the first patient whose own doctor is in and free
    const cabs = qCabins(); const nx = w.find(v => { const dd = docOf(v); return dd.status === 'in' && !cabs.some(c => c.doc === v.doc); });
    if (nx) return ['→', H(`Send ${nx.tok} ${nm(nx)} in — ${dn_(nx)} is free`, `${nx.tok} ${nm(nx)} ko andar bhejo — ${dn_(nx)} free hain`), H('Send in', 'Andar bhejo'), `A.sendIn('${nx.k}')`];
  }
  const cab = inCabin(); const d = qDocId() ? docsHere().find(x => x.id === qDocId()) || doctor() : doctor();
  if (qAllDocs()) { /* send-in handled above */ } else if (d.status !== 'in') return ['⏸', H(`${d.short || d.name} is out${d.out ? ' till ' + hm(d.out.until) : ''}. Waiting patients were told.`, `${d.short || d.name} bahar hain${d.out ? ', ' + hm(d.out.until) + ' tak' : ''}. Line wale patients ko bata diya hai.`), H('Doctor is back', 'Doctor aa gaye'), "A.doc('in')"];
  if (!qAllDocs() && !cab && w.length) return ['→', H(`Send ${w[0].tok} ${nm(w[0])} in — the doctor is free`, `${w[0].tok} ${nm(w[0])} ko andar bhejo — doctor free hain`), H('Send in', 'Andar bhejo'), `A.sendIn('${w[0].k}')`];
  if (up.length) return ['₹', H(`${up[0].tok} ${nm(up[0])} has not paid yet`, `${up[0].tok} ${nm(up[0])} ka paisa baaki hai`), H('Take payment', 'Paisa lo'), `A.go('paylo',{payK:'${up[0].k}'})`];
  const calls = callsOpen();
  if (calls.length) return ['☏', H(`${calls.length} ${calls.length > 1 ? 'people want' : 'person wants'} a call back`, `${calls.length} log call chahte hain`), H('Open', 'Kholo'), "A.go('callsE')"];
  return ['✓', H('All calm. When someone comes, press New patient (or F2).', 'Sab theek hai. Koi aaye to "Naya patient" dabao (ya F2).'), H('New patient', 'Naya patient'), "A.wReset();A.go('newp')"];
}
function trainHtml() {
  const w = waiting(); const cab = inCabin(); const tail = w.slice(1, 7).reverse();
  return `<div class="card" style="padding:18px 22px;cursor:pointer" onclick="A.go('line')"><div style="display:flex;justify-content:space-between"><b>${H('Queue', 'Line')} · ${w.length} ${H('waiting', 'log')}</b><span class="hint">${H('Yellow = not paid yet · click to open the queue', 'Peela = paisa baaki · poori line dekhne ke liye click karo')}</span></div>
    <div class="ctrain" style="margin-top:12px">${w.length > 7 ? `<span class="hint" style="align-self:center">+${w.length - 7}</span>` : ''}${tail.map(v => `<div class="coach ${['later', 'none'].includes(payState(v).s) ? 'unpaid' : ''}">${esc(v.tok)}<small>${esc(nm(v).split(' ')[0])}</small></div>`).join('')}
      ${w[0] ? `<div class="coach nx">${esc(w[0].tok)}<small>${H('Next', 'Agla')}</small></div>` : ''}${qAllDocs() ? docsHere().map(dd => { const c = qCabins().find(x => x.doc === dd.id); return `<div class="coach eng">${c ? esc(c.tok) + H(' inside', ' andar') : H('Cabin empty', 'Cabin khaali')}<small>${esc(dd.short || dd.name)}</small></div>`; }).join('').replace(/<\/div>$/, '') : `<div class="coach eng">${cab ? esc(cab.tok) + H(' inside', ' andar') : H('Cabin empty', 'Cabin khaali')}<small>${esc(doctor().short || doctor().name)}</small>`}</div></div><div class="rail"></div></div>`;
}

/* ================= Homes v5 (approved style, 21 Nov) =================
   Big friendly doors like the first design: each door has its own soft colour, a name and one short line — nothing more.
   No train, no red/yellow alert tags: words say what needs doing. Everything else: "Baaki sab kaam →". */
const PAL = { navy: ['var(--a)', '#fff'], sand: ['#F3E6CC', '#8A5A00'], rose: ['#F6E1DF', '#8E2A22'], sky: ['#E1EEF6', '#2B5F86'], lav: ['#ECE7F6', '#5A4B8A'], sage: ['#E3EFE6', '#2F6B4A'] };
const DI = { plus: 'userPlus', rupee: 'rupee', phone: 'phone', cal: 'calendar', users: 'users', receipt: 'receipt', queue: 'queue', list: 'list', repeat: 'repeat', heart: 'heart', bed: 'bed', clock: 'clock', lock: 'lock', chart: 'chart', settings: 'settings', shield: 'shield', database: 'database', cart: 'cart', doctor: 'doctor', sliders: 'sliders' };
/** One door: what it opens, icon, colour, name, one short line, and an optional small number. */
export const door = (on, ic, col, t, sub, n = '') => { const [bg, fg] = PAL[col] || PAL.sage;
  return `<button class="door v5" onclick="${on}"><span class="ic" style="background:${bg};color:${fg}">${icon(DI[ic] || ic, 28)}</span><b>${t}</b><span>${sub}</span>${n !== '' ? `<span class="n" data-s="${(String(n).match(/^\d+/) || [''])[0]}" style="color:${fg === '#fff' ? 'var(--a)' : fg}">${n}</span>` : ''}</button>`; };
/** 30 Nov 2026 (Alok): everyone with the same job sees the same cards. A card this person is not allowed shows a lock instead of disappearing. */
const lockedDoor = (ic, col, t) => door(`A.lockNote('${H('Not allowed for you. Ask the owner to switch it on.', 'Aapke liye band hai. Owner se chalu karwaiye.')}')`, ic, col, t, `🔒 ${H('Ask the owner to allow this', 'Owner se chalu karwaiye')}`).replace('class="door v5"', 'class="door v5 locked"');
export const doorsRow = list => `<div class="doors" style="grid-template-columns:repeat(3,minmax(0,1fr))">${list.filter(Boolean).join('')}</div>`;
export const moreLink = () => `<div class="morelink"><button onclick="A.go('more')">${H('Everything else', 'Baaki sab kaam')} →</button></div>`;
/** The queue as a clean list: token, name, where they are, money in plain words. */
/* 0.9.40 (PappyJoe gap P01): bookings still to come today, with the one action each needs. Hidden when nothing is booked. */
function comingList(n = 5) { const now = clock(); const t = T(); const one = !qAllDocs() && qDocId();
  const bk = (L().appts || []).filter(a => a.date === t && a.st === 'booked' && (!one || a.doc === one)).sort((a, b) => a.time - b.time); if (!bk.length) return '';
  return `<div class="card linecard"><div class="lh"><b>${H('Coming today', 'Aaj aane wale')} · ${bk.length}</b><button class="link" onclick="A.go('appt')">${H('Appointments', 'Appointment')} →</button></div>
    ${bk.slice(0, n).map(a => { const late = a.time + 10 < now; const p = patient(a.pid) || {}; const d = doctorsAll().find(x => x.id === a.doc) || {};
      return `<div class="lrow"><span class="tk" style="width:72px;font-variant-numeric:tabular-nums">${hm(a.time)}</span><div class="g"><b>${esc(p.name || '')}</b><span>${[doctorsAll().length > 1 ? (d.short || d.name || '') : '', a.why, late ? H(`Late ${now - a.time} min`, `${now - a.time} min late`) : ''].filter(Boolean).map(esc).join(' · ')}</span></div>
        ${late && p.phone ? `<a class="btn3" href="tel:${esc(p.phone)}">${H('Call', 'Call')}</a>&nbsp;` : ''}<button class="btn3" onclick="A.run('v8_appt_arrived',{id:'${a.id}'},r=>'${H('Came · token ', 'Aa gaye · token ')}'+(r.added||''))">${H('Came · give token', 'Aa gaye · token do')}</button></div>`; }).join('')}</div>`; }
function lineList(n = 4) { const cab = inCabin(); const w = waiting(); const rows = [...(cab ? [cab] : []), ...w].slice(0, n);
  if (!rows.length) return `<div class="card linecard"><div class="lh"><b>${H('Queue', 'Line')}</b></div><div class="hint" style="padding:14px 0 4px">${H('Nobody waiting.', 'Line khaali hai.')}</div></div>`;
  return `<div class="card linecard"><div class="lh"><b>${H('Queue', 'Line')} · ${w.length} ${H('waiting', 'log')}</b><button class="link" onclick="A.go('line')">${H('Full queue', 'Poori line dekho')} →</button></div>
    ${rows.map((v, i) => { const ps = payState(v); const due = ps.bill && ps.bill.due ? ps.bill.due : 0; const unpaidV = ['later', 'none'].includes(ps.s);
      return `<div class="lrow" onclick="A.go('line')"><span class="tk">${esc(v.tok)}</span><div class="g"><b>${esc(nm(v))}</b><span>${v === cab ? H('With the doctor', 'Doctor ke paas') : (i === (cab ? 1 : 0) ? H('Next', 'Agla') + ' · ' : '') + waitMin(v) + H(' min', ' min se')}</span></div><span class="st">${unpaidV ? H('Payment ', 'Paisa ') + `<b>${H('due', 'baaki')}</b>` : due ? H('Due ', 'Baaki ') + `<b>${rs(due)}</b>` : ps.s === 'free' ? `<b>Free</b>` : H('Paid', 'Paisa ') + `<b>${H('', 'diya')}</b>`}</span></div>`; }).join('')}</div>`; }
const homeWrap = parts => `<div class="cwrap fade home5">${parts.filter(Boolean).join('')}</div>`;

/* Reception: token, payment, calls first; then appointments, old patients, bills. */
function recHome() {
  const up = unpaid(); const calls = callsOpen(); const pay = can('billing'); const t = T(); const apT = (L().appts || []).filter(a => a.date === t).length;
  const upAmt = up.reduce((a, v) => a + ((payState(v).bill || {}).due || feeOf(v)), 0);
  A.primary = () => { A.wReset(); go('newp'); };
  return ['', '', homeWrap([nowCard(nextAction()), doorsRow([
    door("A.wReset();A.go('newp')", 'plus', 'navy', H('New patient', 'Naya patient aaya'), H('Token from the mobile number', 'Mobile number se token do'), 'F2'),
    pay ? door("A.go('payq')", 'rupee', 'sand', H('Take payment', 'Paisa lena hai'), up.length ? H(`${up.length} not paid yet`, `${up.length} logon ka paisa baaki`) : H('Everyone has paid', 'Sabne paisa de diya'), up.length && upAmt ? rs(upAmt) : '') : lockedDoor('rupee', 'sand', H('Take payment', 'Paisa lena hai')),
    door("A.go('callsE')", 'phone', 'rose', H('Calls & WhatsApp', 'Phone / WhatsApp'), calls.length ? H(`${calls.length} want a call back`, `${calls.length} log call chahte hain`) : H('Nothing waiting', 'Koi baaki nahi'), calls.length || ''),
    ok('appt') ? door("A.go('appt')", 'cal', 'sky', H('Appointments', 'Appointment'), apT ? H(`${apT} today`, `${apT} aaj`) : H('None today', 'Aaj koi nahi')) : '',
    door("A.go('find')", 'users', 'lav', H('Patients', 'Patient'), H('By name or mobile', 'Naam ya mobile se')),
    pay ? door("A.go('bills')", 'receipt', 'sage', H('Bills & the day', 'Bill aur hisaab'), H('Refund, close the day', 'Refund, din band')) : lockedDoor('receipt', 'sage', H('Bills & the day', 'Bill aur hisaab'))]),
    lineList(), comingList(), moreLink(), todayLine(can('money') ? ` · ${rs(money(t, t).total - money(t, t).refunds)} ${H('collected', 'aaye')}` : '')])];
}
const feeOf = v => { try { return (feeFor(v.kind === 'follow' ? 'follow' : 'new') || {}).p || 0; } catch { return 0; } };

/* Doctor (approved C1, 28 Nov): who is next with why they came + the nurse's vitals; a red line for a danger lab result;
   doors show who, not how many; a ward-round door when beds are used. No "seen / waiting" count. */
const CRIT = [[/haemoglobin|^hb\b/i, 7, 20], [/platelet/i, 0.5, 10, 1e5], [/leucocyte|wbc|\btlc\b|white cell/i, 2000, 30000], [/sugar|glucose/i, 50, 400], [/potassium/i, 2.8, 6.2], [/sodium/i, 120, 160], [/creatinine/i, null, 5], [/troponin/i, null, 0.4]];
/** Values in a lab that are dangerously far outside normal: [[test, value], …]. */
export function labDanger(l) { const out = [];
  for (const r of (l && l.vals) || []) { const n = Number(String(r[1] || '').replace(/,/g, '').replace(/[^\d.\-]/g, '')); if (!isFinite(n) || String(r[1] || '').trim() === '') continue;
    const c = CRIT.find(x => x[0].test(String(r[0] || ''))); if (!c) continue; const v = c[3] && n > 1000 ? n / c[3] : n;
    if ((c[1] != null && v < c[1]) || (c[2] != null && v > c[2])) out.push([r[0], r[1]]); }
  return out; }
const VSHOW = [['bp', 'BP', ''], ['temp', 'Temp', ' °F'], ['pulse', 'Pulse', ''], ['spo2', 'SpO₂', '%'], ['sugar', 'Sugar', ''], ['wt', 'Weight', ' kg']];
const firstName = v => esc((nm(v) || '').split(' ')[0]);
function docHome() {
  const cab = inCabin(); const w = waiting().filter(v => v.status === 'waiting'); const nx = cab || w[0]; const p = nx ? patient(nx.pid) || {} : {};
  const fu = (L().rx || []).filter(r => r.follow === T()); const labsT = (L().labs || []).filter(x => x.date === T());
  const danger = labsT.map(l => [l, labDanger(l)]).filter(x => x[1].length);
  const vt = (nx && nx.vitals) || {}; const vchips = VSHOW.filter(([k]) => vt[k]).map(([k, l, u]) => `<span class="vchip">${l} <b>${esc(vt[k])}${u}</b></span>`).join('');
  const why = nx && nx.prob ? `<span class="vchip">${H('Came for', 'Kis liye')}: <b>${esc(nx.prob)}</b></span>` : '';
  const hero = `<div class="card hero5">${nx ? `<div style="flex:1"><div class="hint">${cab ? H('With you now', 'Abhi aapke paas') : H('Next patient', 'Agla patient')} · ${esc(nx.tok)}</div><h2>${esc(p.name || '')}</h2><div class="hint" style="font-size:17px">${esc([p.age ? p.age + ' y' : '', SEX[p.sex] || ''].filter(Boolean).join(' · '))}${p.allergies && !/none/i.test(p.allergies) ? ` · ${H('Allergy', 'Allergy')}: <b style="color:var(--ink)">${esc(p.allergies)}</b>` : ''}</div>${why || vchips ? `<div class="vchips">${why}${vchips}</div>` : ''}</div>
      <div style="display:flex;flex-direction:column;gap:10px"><button class="btn" onclick="${cab ? "A.go('desk')" : `A.callIn('${nx.k}').then(()=>A.go('desk'))`}">${cab ? H('Continue consult', 'Consult chalu rakho') : H('Start consult', 'Consult shuru karo')}</button><button class="btn2" onclick="A.doc('out',15)">${H('Step out for a while', 'Thodi der bahar')}</button></div>`
    : `<div style="flex:1"><h2>${H('No one is waiting', 'Abhi koi patient nahi')}</h2><div class="hint">${H('They appear here the moment reception gives a token.', 'Reception token dete hi yahan dikh jaayega.')}</div></div>`}</div>`;
  const red = danger.length ? `<div class="dangerline"><span>${H('Danger result', 'Khatre wali report')}: <b>${esc((patient(danger[0][0].pid) || {}).name || danger[0][0].name)}</b> — ${esc(danger[0][1].map(x => x[0] + ' ' + x[1]).join(', '))}${danger.length > 1 ? H(` (+${danger.length - 1} more)`, ` (+${danger.length - 1} aur)`) : ''}</span><button class="btn2" onclick="A.go('labs')">${H('See report', 'Report dekho')}</button></div>` : '';
  const ad = admitted(); const bedName = a => ((L().beds || []).find(b => b.id === a.bed) || {}).name || '';
  const names = list => list.slice(0, 2).map(firstName).join(', ');
  return ['', '', homeWrap([hero, red, `<div class="doors" style="grid-template-columns:repeat(${ok('ward') && ad.length ? 4 : 3},minmax(0,1fr))">${[
    door("A.go('dwait')", 'queue', 'navy', H('Waiting patients', 'Ruke hue patient'), w.length > (cab ? 0 : 1) ? H('Next: ', 'Agle: ') + names(w.slice(cab ? 0 : 1)) : H('Nobody else yet', 'Abhi aur koi nahi')),
    door(labJobs().approve.length ? "A.go('labjob',{labTab:'approve'})" : "A.go('labs')", 'list', 'sky', H('Lab reports', 'Lab report'), labJobs().approve.length ? `<span style="color:#8A5A00;font-weight:700">${H(`${labJobs().approve.length} to approve`, `${labJobs().approve.length} approve karni hain`)}</span>${danger.length ? ' · ' : ''}` + (danger.length ? `<span style="color:#8E2A22;font-weight:700">${H(`${danger.length} danger`, `${danger.length} khatra`)}</span>` : '') : danger.length ? `<span style="color:#8E2A22;font-weight:700">${H(`${danger.length} danger`, `${danger.length} khatra`)}</span>${labsT.length > danger.length ? H(` · ${labsT.length - danger.length} new`, ` · ${labsT.length - danger.length} nayi`) : ''}` : labsT.length ? H(`${labsT.length} new today`, `${labsT.length} nayi`) : H('See reports', 'Report dekho')),
    door("A.go('follow')", 'repeat', 'sand', H('Follow-ups', 'Follow-up'), fu.length ? esc(fu.slice(0, 2).map(r => ((patient(r.pid) || {}).name || '').split(' ')[0]).join(', ')) : H('None today', 'Aaj koi nahi')),
    ok('ward') && ad.length ? door("A.go('ward')", 'bed', 'sage', H('Ward round', 'Ward round'), esc(ad.slice(0, 3).map(a => bedName(a) || ((patient(a.pid) || {}).name || '').split(' ')[0]).join(' · '))) : ''].filter(Boolean).join('')}</div>`,
    moreLink()])];
}

/* 30 Nov 2026 (Alok picked option C): the doctor's day on one page — how much is left, who is with me,
   the big cards (live counts), then every patient in order with the next one briefed. The earlier docHome stays above, unused. */
const KIND5 = { new: ['New', 'Naya'], follow: ['Follow-up', 'Follow-up'], proc: ['Procedure', 'Procedure'] };
function dh5css() { if (document.getElementById('dh5-css')) return; const st = document.createElement('style'); st.id = 'dh5-css'; st.textContent = `
.dh5{max-width:1180px;margin:0 auto;display:flex;flex-direction:column;gap:18px}
.dh5 .dtop5 .big{font:600 44px/1 'Newsreader',Georgia,serif;letter-spacing:-.01em}.dh5 .dtop5 .big small{font:500 18px 'IBM Plex Sans',sans-serif;color:var(--mute);margin-left:14px}
.dh5 .bar{display:flex;gap:4px;margin-top:14px;width:560px;max-width:100%}.dh5 .bar i{flex:1;height:8px;border-radius:4px;background:#E9E3D6}
.dh5 .bar i.s{background:#8A6A1F}.dh5 .bar i.n{background:#fff;border:2px solid #8A6A1F;height:4px}.dh5 .bar i.w{background:#D8CBAE}
.dh5 .dnow{display:flex;align-items:center;gap:18px;padding:18px 22px;background:#FBF8F1}
.dh5 .tk5{font-weight:700;font-variant-numeric:tabular-nums;font-size:15px;background:#F3EEE2;border-radius:10px;padding:8px 10px;min-width:48px;text-align:center}
.dh5 .lab5{font-size:13px;font-weight:600;color:var(--mute2);letter-spacing:.02em}.dh5 .nm5{font-size:19px;font-weight:600}.dh5 .sub5{font-size:14.5px;color:var(--mute)}
.dh5 kbd{font:600 11px 'IBM Plex Sans';border:1px solid rgb(255 255 255 / .5);border-radius:5px;padding:2px 5px;margin-left:8px;opacity:.85}
.dh5 .doors{gap:16px}.dh5 .door{min-height:150px;padding:20px 22px}.dh5 .door b{font-size:20px}.dh5 .door span{font-size:14.5px}
.dh5 .pl{padding:0;overflow:hidden}.dh5 .pl .hd{display:flex;justify-content:space-between;align-items:baseline;padding:16px 22px 8px}
.dh5 .pr{border-top:1px solid #EEE8DC;padding:12px 22px;cursor:pointer}.dh5 .pr:hover{background:rgb(0 0 0 / .02)}
.dh5 .prow{display:grid;grid-template-columns:80px 1fr 80px 190px;gap:14px;align-items:center;font-size:15.5px}.dh5 .prow>:last-child{justify-self:end}
.dh5 .prow .t{white-space:nowrap;font-weight:700;font-variant-numeric:tabular-nums}.dh5 .m2{color:var(--mute2)}
.dh5 .nx{background:#FBF8F1;padding:16px 22px 14px;cursor:default}.dh5 .nx:hover{background:#FBF8F1}
.dh5 .brief{margin:6px 0 0 94px;display:grid;grid-template-columns:120px 1fr}.dh5 .brief>*{padding:10px 0;border-bottom:1px solid #EEE8DC;font-size:15px}.dh5 .brief>span{color:var(--mute2);font-size:14px}
.dh5 .fl{display:inline-block;background:#F6E1DF;color:#8E2A22;font-weight:600;border-radius:7px;padding:1px 8px;font-size:13.5px;margin-left:6px}
.dh5 .okc{display:inline-block;background:#E8EFE9;color:#24563A;font-weight:600;border-radius:7px;padding:1px 8px;font-size:13.5px;margin-right:6px}
.dh5 .wc{display:inline-block;background:#F3E6CC;color:#8A5A00;font-weight:600;border-radius:7px;padding:1px 8px;font-size:13.5px}
.dh5 .later{color:var(--mute)}.dh5 .later .t{color:var(--mute2);font-weight:500}.dh5 .done5{opacity:.6}
.dh5 .seen5{display:block;width:100%;text-align:left;padding:12px 22px;border:0;border-top:1px solid #EEE8DC;background:none;font:600 14px 'IBM Plex Sans';color:#8A6A1F}
@media (max-width:1100px){.dh5 .prow{grid-template-columns:52px 1fr 60px auto}.dh5 .brief{margin-left:0;grid-template-columns:100px 1fr}}`; document.head.appendChild(st); }
function docHome5() {
  dh5css(); const t = T(); const now = clock();
  const cab = inCabin(); const w = waiting().filter(v => v.status === 'waiting'); const held = todayVisits().filter(v => v.held && v.status === 'waiting');
  const seen = done(); const one = !qAllDocs() && qDocId();
  const bk = (L().appts || []).filter(a => a.date === t && a.st === 'booked' && (!one || a.doc === one)).sort((a, b) => a.time - b.time);
  const left = w.length + (cab ? 1 : 0) + bk.length + held.length;
  // how long each patient takes (this doctor, today) → when the day ends; shown only once 3 are seen
  const durs = seen.map(v => v.endm != null && v.started != null ? v.endm - v.started : 0).filter(m => m > 0 && m < 90);
  const avg = durs.length >= 3 ? durs.reduce((a, b) => a + b, 0) / durs.length : 0;
  const till = avg && left ? hm(now + Math.round(avg * left)) : '';
  const bar = seen.map(() => '<i class="s"></i>').join('') + (cab ? '<i class="n"></i>' : '') + [...held, ...w].map(() => '<i class="w"></i>').join('') + bk.map(() => '<i></i>').join('');
  // 30 Nov 2026 (Alok): no "N left" line or day dots on top; kept here unused
  const top = `<div class="dtop5"><div class="big">${left ? H(`${left} left`, `${left} baaki`) : H('All done', 'Sab ho gaye')}${till ? `<small>${H('till', 'tak')} ${till}</small>` : ''}</div>${bar ? `<div class="bar">${bar}</div>` : ''}</div>`;
  const nx = w[0]; A.primary = cab ? () => go('desk') : nx ? () => A.callIn(nx.k).then(() => go('desk')) : null;
  const pa = v => patient(v.pid) || {}; const age = p => [p.age ? p.age + ' ' + (p.sex || '') : ''].filter(Boolean)[0] || '';
  const mins = v => v.started != null ? Math.max(0, now - v.started) : 0;
  const strip = cab ? `<div class="card dnow"><span class="tk5">${esc(cab.tok)}</span><div style="flex:1"><div class="lab5">${H('WITH YOU', 'AAPKE PAAS')}${mins(cab) ? ' · ' + mins(cab) + ' MIN' : ''}</div><div class="nm5">${esc(pa(cab).name || '')}</div><div class="sub5">${esc([age(pa(cab)), cab.prob].filter(Boolean).join(' · '))}</div></div><button class="btn" onclick="A.go('desk')">${H('Continue', 'Chalu rakho')}<kbd>Enter</kbd></button></div>`
    : nx ? `<div class="card dnow"><div style="flex:1"><div class="nm5">${H('Cabin is empty', 'Cabin khaali hai')}</div></div><button class="btn" onclick="A.callIn('${nx.k}').then(()=>A.go('desk'))">${H('Call', 'Bulao')} ${esc(nx.tok)}<kbd>Enter</kbd></button></div>` : '';
  // cards
  const labsT = (L().labs || []).filter(x => x.date === t); const danger = labsT.filter(l => labDanger(l).length); const appr = labJobs().approve.length;
  const fuNot = (L().rx || []).filter(r => r.follow === t && !todayVisits().some(v => v.pid === r.pid)); const ad = admitted();
  const first = list => esc(list.slice(0, 3).map(x => ((patient(x.pid) || {}).name || x.name || '').split(' ')[0]).filter(Boolean).join(', '));
  const nRep = labsT.length + appr;
  const cards = [
    door("A.go('dwait')", 'queue', 'navy', H('Waiting patients', 'Ruke hue patient'), w.length ? H('Next: ', 'Agle: ') + first(w.slice(0, 2)) : H('Nobody yet', 'Abhi koi nahi'), w.length ? H(`${w.length} waiting`, `${w.length} ruke hain`) : ''),
    door(appr ? "A.go('labjob',{labTab:'approve'})" : "A.go('labs')", 'list', 'rose', H('Reports back', 'Report aayi'), nRep ? (danger.length ? `${first(danger)} · ${esc(labDanger(danger[0]).map(x => x[0]).join(', '))} ${H('high', 'zyada')}` : first(labsT) || H(`${appr} to approve`, `${appr} approve karni`)) : H('None today', 'Aaj koi nahi'), nRep ? `${nRep}${danger.length ? ' · ' + H(`${danger.length} high`, `${danger.length} khatra`) : ''}` : ''),
    door("A.go('dwait')", 'clock', 'sand', H('Back after test', 'Test ke baad'), held.length ? first(held) : H('No one', 'Koi nahi'), held.length ? String(held.length) : ''),
    door("A.go('follow')", 'repeat', 'sky', H('Follow-ups not come', 'Follow-up nahi aaye'), fuNot.length ? first(fuNot) : H('Everyone came', 'Sab aa gaye'), fuNot.length ? String(fuNot.length) : ''),
    door("A.go('appt')", 'cal', 'sage', H('Booked today', 'Aaj ki booking'), bk.length ? `${H('Next', 'Agla')} ${hm(bk[0].time)} · ${first(bk.slice(0, 1))}` : H('None left', 'Koi nahi bachi'), bk.length ? String(bk.length) : ''),
    ok('ward') ? door("A.go('ward')", 'bed', 'lav', H('Admitted', 'Bharti'), ad.length ? first(ad) : H('No one admitted', 'Koi bharti nahi'), ad.length ? String(ad.length) : '') : ''].filter(Boolean);
  // patients in order; the next one briefed
  const brief = v => { const p = pa(v); const last = rxOf(v.pid).filter(r => r.date < t)[0];
    const since = (L().labs || []).filter(l => l.pid === v.pid && (!last || l.date >= last.date)).slice(-2);
    const vt = v.vitals || {}; const vs = VSHOW.filter(([k]) => vt[k]).map(([k, l, u]) => `${l} ${esc(vt[k])}${u}`).join(' · '); const ps = payState(v).s; const paid = !['later', 'none'].includes(ps);
    const rows = [[H('Came for', 'Kis liye'), esc(v.prob || '')],
      [H('Last time', 'Pichhli baar'), last ? esc([dayText(last.date, t), last.finding, (last.meds || []).slice(0, 3).map(m => m.n).join(', ')].filter(Boolean).join(' · ')) : ''],
      [H('Since then', 'Uske baad'), since.map(l => { const d = labDanger(l); return esc(l.name || l.test || H('Report', 'Report')) + (d.length ? ' · ' + d.map(x => `${esc(x[0])} <b>${esc(x[1])}</b><span class="fl">${H('High', 'Zyada')}</span>`).join(' ') : ''); }).join(' · ')],
      [H('Today', 'Aaj'), (vs ? `<span class="okc">${H('Vitals done', 'Vitals ho gaye')}</span>${vs} · ` : '') + (paid ? `<span class="okc">${H('Paid', 'Paid')}</span>` : `<span class="wc">${H('Not paid', 'Paise baaki')}</span>`)],
      [H('Allergy', 'Allergy'), p.allergies && !/none/i.test(p.allergies) ? esc(p.allergies) : '']].filter(r => r[1]);
    return rows.length ? `<div class="brief">${rows.map(r => `<span>${r[0]}</span><div>${r[1]}</div>`).join('')}</div>` : ''; };
  const row = (v, cls = '') => { const p = pa(v); const due = ['later', 'none'].includes(payState(v).s); const k = KIND5[v.kind];
    return `<div class="pr ${cls}" onclick="A.callIn('${v.k}').then(()=>A.go('desk'))"><div class="prow"><span class="t">${esc(v.tok)}</span><span>${cls === 'nx' ? `<b>${esc(p.name || '')}</b>` : esc(p.name || '')} <span class="m2">${esc(['', age(p), k ? H(k[0], k[1]) : ''].filter(Boolean).join(' · ') ? '· ' + [age(p), k ? H(k[0], k[1]) : ''].filter(Boolean).join(' · ') : '')}</span></span><span class="m2">${waitMin(v) ? waitMin(v) + ' min' : ''}</span>${cls === 'nx' ? `<button class="btn2" onclick="event.stopPropagation();A.callIn('${v.k}').then(()=>A.go('desk'))">${cab ? H(`Call in after ${esc((pa(cab).name || '').split(' ')[0])}`, `${esc((pa(cab).name || '').split(' ')[0])} ke baad bulao`) : H('Call in', 'Bulao')}</button>` : due ? `<span class="wc">${H('Not paid', 'Paise baaki')}</span>` : '<span></span>'}</div>${cls === 'nx' ? brief(v) : ''}</div>`; };
  const bkRow = a => { const p = patient(a.pid) || {}; return `<div class="pr later" onclick="A.go('appt')"><div class="prow"><span class="t">${hm(a.time)}</span><span>${esc(p.name || '')} <span class="m2">· ${H('Booked', 'Booking')}</span></span><span></span><span></span></div></div>`; };
  const seenRows = S.f.dh5Seen ? seen.slice().reverse().map(v => { const p = pa(v); return `<div class="pr done5" onclick="A.go('pfile',{pid:'${v.pid}'})"><div class="prow"><span class="t">${esc(v.tok)}</span><span>${esc(p.name || '')}</span><span></span><span class="m2">${H('Seen', 'Dekh liya')}</span></div></div>`; }).join('') : '';
  const list = (w.length || bk.length || seen.length) ? `<div class="card pl"><div class="hd"><span class="lab5">${H('PATIENTS TODAY', 'AAJ KE PATIENT')}</span></div>
    ${w.map((v, i) => row(v, i === 0 ? 'nx' : '')).join('')}${bk.slice(0, 5).map(bkRow).join('')}${bk.length > 5 ? `<div class="pr later" onclick="A.go('appt')"><div class="prow"><span class="t"></span><span>+${bk.length - 5} ${H('more booked', 'aur booking')}</span><span></span><span></span></div></div>` : ''}
    ${seen.length ? `<button class="seen5" onclick="S.f.dh5Seen=!S.f.dh5Seen;A.draw?A.draw():draw()">${H(`${seen.length} seen today`, `Aaj ${seen.length} dekhe`)} ${S.f.dh5Seen ? '▴' : '▾'}</button>${seenRows}` : ''}</div>` : '';
  return ['', '', `<div class="cwrap fade home5"><div class="dh5">${strip}<div class="doors" style="grid-template-columns:repeat(3,minmax(0,1fr))">${cards.join('')}</div>${list}</div></div>`];
}

/* Nurse: vitals first. */
function nurseHome() {
  const w = waiting().filter(v => v.status === 'waiting'); const need = w.filter(v => !v.vitals || !Object.keys(v.vitals).length); const ad = admitted();
  const now = need.length ? ['♥', H(`Take vitals for ${need[0].tok} ${nm(need[0])}`, `${need[0].tok} ${nm(need[0])} ke vitals lo`), H('Take vitals', 'Vitals lo'), `A.go('vit',{vitK:'${need[0].k}'})`]
    : w.length ? ['✓', H('All vitals are done.', 'Sabke vitals ho gaye.'), '', ''] : ['✓', H('Nobody is waiting right now.', 'Abhi line mein koi nahi.'), '', ''];
  return ['', '', homeWrap([nowCard(now), doorsRow([
    door("A.go('vit')", 'heart', 'navy', H('Vitals', 'Vitals lena'), need.length ? H(`${need.length} still to take`, `${need.length} logon ke baaki`) : w.length ? H('All done', 'Sab ho gaye') : H('Nobody waiting', 'Koi line mein nahi')),
    ok('ward') ? door("A.go('ward')", 'bed', 'sky', H('Ward', 'Ward / bharti'), ad.length ? H(`${ad.length} admitted`, `${ad.length} bharti`) : H('No one admitted', 'Koi bharti nahi')) : '',
    door("A.go('labs')", 'list', 'lav', H('Add a report', 'Report jodo'), H('Photo or PDF', 'Photo ya PDF'))]), lineList(), moreLink()])];
}

/* Accounts: money in, money due, close the day. */
function accHome() {
  const t = T(); const M = money(t, t); const up = unpaid(); const closed = cashDays().some(c => c.date === t || c.day === t);
  const dueAll = (L().bills || []).reduce((a, b) => a + (b.due || 0), 0);
  const now = up.length ? ['₹', H(`${up.length} in today's queue have not paid`, `Aaj ki line mein ${up.length} logon ka paisa baaki`), H('Take payment', 'Paisa lo'), "A.go('payq')"]
    : !closed ? ['▣', H('When the clinic shuts: count the cash and close the day.', 'Clinic band ho to: cash gino aur din band karo.'), H('Close the day', 'Din band karo'), "A.go('close')"]
    : ['✓', H('Today is closed and matched.', 'Aaj ka hisaab band aur match ho gaya.'), '', ''];
  const hero = `<div class="card hero5"><div style="flex:1"><div class="hint">${H('Collected today', 'Aaj aaye')}</div><div class="bignum">${rs(M.total - M.refunds)}</div><div class="hint">UPI ${rs(M.upi)} · Cash ${rs(M.cash)} · Card ${rs(M.card)}</div></div></div>`;
  return ['', '', homeWrap([hero, nowCard(now), doorsRow([
    door("A.go('duesE')", 'clock', 'navy', H('Money due', 'Baaki paisa'), dueAll ? rs(dueAll) : H('Nothing due', 'Kuch baaki nahi')),
    door("A.go('bills')", 'receipt', 'sand', H('Bills & refunds', 'Bill aur refund'), H('Find, print, refund', 'Dhundho, print, refund')),
    door("A.go('exp')", 'rupee', 'rose', H('Expenses', 'Kharcha likho'), H('Rent, salary, supplies', 'Kiraya, salary, saamaan')),
    door("A.go('close')", 'lock', 'sage', H('Close the day', 'Din band karo'), closed ? H('Done for today', 'Aaj ka ho gaya') : H('Count cash, match UPI', 'Cash gino, UPI milao')),
    door("A.go('reports')", 'chart', 'sky', H('Reports', 'Reports'), H('How the clinic is doing', 'Clinic kaisa chal raha hai')),
    ok('ledger') ? door("A.go('ledger')", 'list', 'lav', H('Accounts book', 'Hisaab kitaab'), H('Cash, bank, vouchers', 'Cash, bank, voucher')) : '']), moreLink()])];
}

/* Admin: people, setup, backups. */
function adminHome() {
  // approved C5 (28 Nov): what is still missing, one step at a time; a "What we use" door (switch parts of the app on/off)
  const ds = (L().doctors || []).filter(d => d.active !== false);
  const steps = [
    [!!(L().name && L().address && L().phone), H('Clinic name, address and phone', 'Clinic ka naam, pata aur phone'), "A.go('settings')"],
    [ds.length > 0 && ds.every(d => d.reg && d.sign), ds.find(d => !d.reg || !d.sign) ? H(`${ds.find(d => !d.reg || !d.sign).name}'s registration no. and signature — they print on every prescription`, `${ds.find(d => !d.reg || !d.sign).name} ka registration no. aur signature — har parchi par chhapta hai`) : H('Doctor details', 'Doctor ki details'), `A.openDoc ? A.openDoc('${(ds.find(d => !d.reg || !d.sign) || {}).id || ''}') : A.go('doctors')`],
    [(L().staff || []).length > 0, H('Staff and their logins', 'Staff aur unke login'), "A.go('team')"],
    [(L().treatments || []).length > 0, H('Services and fees', 'Services aur fees'), "A.go('prices')"]];
  const doneN = steps.filter(x => x[0]).length; const miss = steps.find(x => !x[0]);
  const now = miss ? ['⚙', H(`${doneN} of ${steps.length} done. Next: `, `${steps.length} mein se ${doneN} ho gaye. Ab: `) + miss[1], H('Finish this', 'Ye poora karo'), miss[2]]
    : ['✓', H('Clinic setup is complete. Every change is written in the change log.', 'Clinic setup poora hai. Har badlaav change log mein likha jaata hai.'), '', ''];
  return ['', '', homeWrap([nowCard(now), `<div class="setbar" role="progressbar" aria-valuemin="0" aria-valuemax="${steps.length}" aria-valuenow="${doneN}" aria-label="${H('Setup done', 'Setup hua')}"><i style="width:${Math.round(doneN / steps.length * 100)}%"></i></div>`, doorsRow([
    door("A.go('team')", 'users', 'navy', H('Staff & logins', 'Staff aur login'), `${(L().staff || []).length} ${H('people', 'log')}`),
    door("A.go('doctors')", 'doctor', 'sand', H('Doctors', 'Doctors'), steps[1][0] ? H('Fees, timings', 'Fees, timing') : `<span style="color:#8E2A22;font-weight:700">${H('Details missing', 'Details baaki')}</span>`),
    door("A.go('offline')", 'database', 'sage', H('Backups', 'Backup'), H('Keep data safe', 'Data safe rakho')),
    door("A.go('settings')", 'settings', 'sky', H('Settings', 'Settings'), H('Clinic, print, lists', 'Clinic, print, list')),
    door("A.go('feerules')", 'sliders', 'lav', H('Charges & rules', 'Charges aur niyam'), H('Registration, emergency', 'Registration, emergency')),
    me().role === 'owner' ? door("A.go('whatweuse')", 'list', 'rose', H('What we use', 'Hum kya use karte hain'), H('Lab, pharmacy, beds… on / off', 'Lab, pharmacy, bed… chalu / band')) : door("A.go('control')", 'shield', 'rose', H('Plan & licence', 'Plan aur licence'), H('Valid till, renew', 'Kab tak, renew'))]), moreLink()])];
}

/* Pharmacist: sell, stock, bills. */
function pharmHome() {
  const low = (L().stock || []).filter(i => i.qty <= i.min);
  return ['', '', homeWrap([nowCard(low.length ? ['!', H(`${low.length} item${low.length === 1 ? ' is' : 's are'} running low — order soon`, `${low.length} cheezein kam bachi hain — jaldi mangao`), H('See stock', 'Stock dekho'), "A.go('stock')"] : !(L().stock || []).length ? ['+', H('No medicines added yet. Add them, or bring your list from Excel.', 'Abhi koi dawai nahi judi. Jodiye, ya Excel se list laiye.'), H('Add medicines', 'Dawai jodo'), "A.go('stock')"] : ['✓', H('Stock is fine.', 'Stock theek hai.'), H('Sell medicine', 'Dawai becho'), "A.go('counter')"]), doorsRow([
    door("A.go('counter')", 'cart', 'navy', H('Sell medicine', 'Dawai becho'), H('Bill in one go', 'Ek baar mein bill')),
    door("A.go('stock')", 'list', 'sand', H('Stock', 'Stock'), !(L().stock || []).length ? H('0 medicines', '0 dawai') : low.length ? H(`${low.length} running low`, `${low.length} kam bachi`) : H('All fine', 'Sab theek')),
    door("A.go('bills')", 'receipt', 'sky', H('My bills', 'Meri bill'), H('Pharmacy bills only', 'Sirf dawai ki bill'))]), moreLink()])];
}

/* Lab (approved C4, 28 Nov): urgent first, then three jobs — samples to collect, results to type, reports to approve. */
export const labJobs = () => {
  const labs = L().labs || []; const T0 = T(); const adm = new Set((L().admissions || []).filter(a => a.status === 'in').map(a => a.pid));
  const have = new Set(labs.filter(l => l.date === T0).map(l => l.pid + '|' + String(l.name).toLowerCase()));
  const collect = (L().labOrders || []).filter(o => !have.has(o.pid + '|' + o.test.toLowerCase())).map(o => ({ ...o, urgent: adm.has(o.pid) }));
  const type = labs.filter(l => l.status === 'collected'); const approve = labs.filter(l => l.status === 'typed');
  const urg = x => (x.urgent || adm.has(x.pid)) ? 0 : 1; [collect, type, approve].forEach(a => a.sort((p, q) => urg(p) - urg(q)));
  return { collect, type, approve, adm };
};
function labHome() {
  const J = labJobs(); const pn = pid => esc(((patient(pid) || {}).name || '').split(' ')[0]);
  const first = J.type[0] || null; const firstC = J.collect[0] || null;
  const now = first ? ['⎙', H(`Type ${(patient(first.pid) || {}).name || ''}'s ${first.name} first${first.urgent || J.adm.has(first.pid) ? ' — urgent' : ''}.`, `Pehle ${(patient(first.pid) || {}).name || ''} ka ${first.name} likho${first.urgent || J.adm.has(first.pid) ? ' — urgent' : ''}.`), H('Type results', 'Result likho'), `A.go('labjob',{labTab:'type',labSel:'${first.id}'})`]
    : firstC ? ['⎙', H(`Take the sample: ${(patient(firstC.pid) || {}).name || ''} — ${firstC.test}.`, `Sample lo: ${(patient(firstC.pid) || {}).name || ''} — ${firstC.test}.`), H('Samples', 'Sample'), "A.go('labjob',{labTab:'collect'})"]
    : ['✓', H('Nothing waiting in the lab right now.', 'Abhi lab mein kuch baaki nahi.'), H('Add a report', 'Report jodo'), "A.go('labs')"];
  return ['', '', homeWrap([nowCard(now), doorsRow([
    door("A.go('labjob',{labTab:'collect'})", 'list', 'sky', H('Samples to collect', 'Sample lene hain'), J.collect.length ? H('Doctor ordered — ', 'Doctor ne likha — ') + J.collect.slice(0, 2).map(o => pn(o.pid)).join(', ') : H('None right now', 'Abhi koi nahi'), J.collect.length || ''),
    door("A.go('labjob',{labTab:'type'})", 'list', 'navy', H('Results to type', 'Result likhne hain'), J.type.length ? H('Urgent and ward first', 'Urgent aur ward pehle') : H('None right now', 'Abhi koi nahi'), J.type.length || ''),
    door("A.go('labjob',{labTab:'approve'})", 'list', 'sage', H('Reports to approve', 'Approve hone hain'), H('Doctor checks and approves', 'Doctor check karke approve karte hain'), J.approve.length || '')]), moreLink()])];
}

/* Owner: the day in one look, what needs him, then six doors. */
function ownerHome() {
  const t = T(); const M = money(t, t); const lastW = money(addD(t, -7), addD(t, -7)); const diff = (M.total - M.refunds) - (lastW.total - lastW.refunds);
  const short = cashDays().filter(c => c.diff && !c.checked); const dueAll = (L().bills || []).reduce((a, b) => a + (b.due || 0), 0);
  // approved C3 (28 Nov): four numbers instead of the "Earned today" box. Beds and insurance show only when the clinic uses them.
  const cab = inCabin(); const wN = waiting().filter(v => v.status === 'waiting').length;
  const beds = (L().beds || []).filter(b => b.active); const inAdm = (L().admissions || []).filter(a => a.status === 'in');
  const OPEN = c => !/settled|closed|rejected|written|paid/i.test(String(c.status || ''));
  const cl = (L().claims || []).filter(OPEN); const clAmt = cl.reduce((a, c) => a + (Number(c.insDue) || Number(c.claimed) || Number(c.approved) || Number(c.asked) || 0), 0);
  const old30 = cl.filter(c => c.date && c.date < addD(t, -30)).length;
  const lakh = n => n >= 1e5 ? '₹' + (Math.round(n / 1e4) / 10) + ' L' : rs(n);
  const tile = (label, big, sub, col = '') => `<div class="card stat4"><span class="hint">${label}</span><b>${big}</b><span class="s${col ? ' ' + col : ''}">${sub}</span></div>`;
  const hero = `<div class="stat4row">${[
    tile(H('Money in today', 'Aaj aaya paisa'), rs(M.total - M.refunds), (diff >= 0 ? rs(diff) + H(' more', ' zyada') : rs(-diff) + H(' less', ' kam')) + H(' than last week', ' pichhle hafte se'), diff >= 0 ? 'up' : ''),
    ok('ward') && beds.length ? tile(H('Beds full', 'Bed bhare'), `${inAdm.length} ${H('of', 'mein se')} ${beds.length}`, `${Math.max(0, beds.length - inAdm.length)} ${H('free', 'khaali')}`) : '',
    tile(H('Patients seen', 'Patient dekhe'), String(done().length), `${wN + (cab ? 1 : 0)} ${H('waiting now', 'abhi line mein')}${cab ? H(' (1 inside)', ' (1 andar)') : ''}`),
    (ok('claims') || (L().claims || []).length) && cl.length ? tile(H('Insurance money stuck', 'Insurance ka paisa ruka'), lakh(clAmt), old30 ? H(`${old30} claims over 30 days`, `${old30} claim 30 din se purane`) : H(`${cl.length} open claims`, `${cl.length} claim khule`), old30 ? 'warn' : '') : ''].filter(Boolean).join('')}</div>`;
  const apw = (L().approvals || []).filter(a => a.status === 'wait');
  const need = apw.length ? ['₹', H(`${apw.length} discount approval waiting — ${apw[0].name} ₹${apw[0].amount}`, `${apw.length} discount approval ruka hai — ${apw[0].name} ₹${apw[0].amount}`), H('Open', 'Dekho'), "A.m3Open('approvals')"] : short.length ? ['!', H(`${short.length} day${short.length > 1 ? 's' : ''} the cash did not match`, `${short.length} din cash match nahi hua`), H('See', 'Dekho'), "A.go('close')"] : null;
  return ['', '', homeWrap([hero, need ? nowCard(need) : '', doorsRow([
    door("A.go('money')", 'rupee', 'navy', H('Money', 'Paisa'), H('Today, month, by doctor', 'Aaj, mahina, doctor wise')),
    door("A.go('team')", 'users', 'sand', H('Staff', 'Staff'), `${(L().staff || []).length} ${H('people', 'log')}`),
    door("A.go('reports')", 'chart', 'sky', H('Reports', 'Reports'), H('How the clinic is doing', 'Clinic kaisa chal raha hai')),
    door("A.go('duesE')", 'clock', 'rose', H('Money due', 'Baaki paisa'), dueAll ? rs(dueAll) : H('Nothing due', 'Kuch baaki nahi')),
    door("A.go('exp')", 'receipt', 'lav', H('Expenses', 'Kharche'), H('Rent, salary, supplies', 'Kiraya, salary, saamaan')),
    door("A.go('settings')", 'settings', 'sage', H('Settings', 'Settings'), H('Clinic, fees, licence', 'Clinic, fees, licence'))]), moreLink()])];
}
const addD = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return (x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`)(x); }; // local date (toISOString shifted a day back in India) — audit 29 Nov

/* ================= "Everything else" and Clinic settings ================= */
SCREENS.more = () => { const ok2 = id => !window.CD_allowed || window.CD_allowed(id);
  const box = l => l.filter(([k]) => ok2(k)).map(([k, i, t, d]) => `<button onclick="A.go('${k}')"><i>${i}</i><div><b>${t}</b><span>${d}</span></div></button>`).join('');
  return [H('Everything else', 'Baaki sab'), H('Every part of the app. Ctrl+K searches any screen by name.', 'App ka har hissa. Ctrl+K dabake kisi bhi screen ka naam likho.'), `<div class="morepg">${box([
  ['line', '◉', H('Queue', 'Poori line'), H('Send in, vitals, payment, who left', 'Andar bhejo, vitals, paisa, kaun chala gaya')],
  ['appt', '◷', H('Appointments', 'Appointment'), H('Book, move, cancel; today and tomorrow', 'Book, badlo, cancel; aaj aur kal')], ['patients', '☺', H('Patients', 'Patients'), H('Search anyone, open their file, family', 'Kisi ko bhi dhundho, file, family')],
  ['follow', '↻', H('Follow-ups', 'Follow-up'), H('Who should come back, reminders', 'Kise wapas aana hai, reminder')], ['callsE', '☏', H('Calls & WhatsApp', 'Phone / WhatsApp'), H('Missed calls, call backs', 'Missed call, call back')],
  ['bills', '▤', H('Bills & refunds', 'Bill aur refund'), H('Every bill, print or PDF, refund', 'Har bill, print/PDF, refund')], ['duesE', '⌛', H('Dues', 'Baaki paisa'), H('Old bills not fully paid, discount on clearing', 'Purane bill ka baaki paisa, discount ke saath')],
  ['counter', '⊕', H('Counter sale', 'Counter sale'), H('Sell without a doctor visit', 'Bina doctor visit ke bechna')], ['packages', '▣', H('Packages', 'Packages'), H('Session packages, sittings left', 'Session package, kitni sitting baaki')],
  ['stock', '▥', H('Stock', 'Stock'), H('Medicines and products, low stock', 'Dawai aur saamaan, kam stock')], ['labs', '⎙', H('Lab reports & photos', 'Lab report / photo'), H('Add and see reports', 'Report jodo aur dekho')],
  ['ward', '▭', H('Ward / IPD', 'Ward / bharti'), H('Admitted patients, charges, discharge', 'Bharti patient, kharche, chhutti')], ['admit', '+', H('Admit a patient', 'Patient bharti karo'), H('Bed, doctor, advance', 'Bed, doctor, advance')],
  ['discharged', '↗', H('Discharged', 'Chhutti mil gayi'), H('Past admissions and summaries', 'Purani bharti aur summary')], ['beds', '▤', H('Beds & wards', 'Bed aur ward'), H('Add beds, rent per day', 'Bed jodo, roz ka kiraya')],
  ['claims', '⛨', H('Insurance / TPA', 'Insurance / TPA'), H('Pre-auth, query, settle', 'Pre-auth, query, settle')], ['close', '▣', H('Close the day', 'Din band karo'), H('Count cash, match UPI and card', 'Cash gino, UPI/card milao')],
  ['exp', '−', H('Expenses', 'Kharche'), H('Rent, salary, supplies', 'Kiraya, salary, saamaan')], ['ledger', '≡', H('Accounts book', 'Hisaab kitaab'), H('Cash, bank, vouchers', 'Cash, bank, voucher')],
  ['money', '₹', H('Money', 'Paisa'), H('Today and month', 'Aaj aur mahina')], ['refs', '⇄', H('Referrals', 'Referral'), H('Doctors who sent patients', 'Jin doctors ne patient bheje')],
  ['reports', '▤', H('Reports', 'Reports'), H('Patients, money, dues — Excel or PDF', 'Patients, paisa, udhaar — Excel/PDF')], ['desk', '℞', H('Doctor desk', 'Doctor desk'), H('Consult and prescription', 'Consult aur parchi')]])}</div>`]; };
/* Rules that apply on their own: registration charge + validity, emergency hours, the owner's night report. */
/** Address: type the pin code → the areas of that pin open in a list right under the box (nothing on the screen moves) →
 * pick one → area / city and district, state fill by themselves → type the house and street. Every box can still be typed. */
function addrBlock() {
  const box = (k, l, ph) => `<div class="fld"><label>${l}</label><input class="in" id="f_${k}" value="${esc(S.f[k] || '')}" placeholder="${esc(ph)}" oninput="A.field('${k}',this.value)" autocomplete="off"></div>`;
  const ds = [S.f.ndist, S.f.nstate].filter(Boolean).join(', ');
  return `<div style="display:grid;grid-template-columns:170px 1fr 1fr;gap:16px;align-items:start">
      <div class="fld pinwrap"><label>${H('Pin code', 'Pin code')}</label><input class="in" id="f_npin" inputmode="numeric" maxlength="6" autocomplete="off" value="${esc(S.f.npin || '')}" placeholder="201310" oninput="A.pinType(this)" onkeydown="A.pcKey(event)" onblur="setTimeout(()=>A.pinHide(),180)" onfocus="if(String(this.value).length===6)A.pinShow()"><div class="pinpop" id="pinpop"></div></div>
      ${box('npo', H('Area / city', 'Area / shahar'), H('Comes from the pin code', 'Pin code se aayega'))}
      <div class="fld"><label>${H('District, state', 'District, state')}</label><input class="in" id="f_nds" value="${esc(ds)}" placeholder="${H('Comes from the pin code', 'Pin code se aayega')}" oninput="A.dsType(this.value)" autocomplete="off"></div></div>
    ${box('naddr', H('House no., street, landmark (optional)', 'Ghar no., gali, landmark (zaroori nahi)'), H('e.g. H-12, Gali 3, near Shiv Mandir', 'jaise H-12, Gali 3, Shiv Mandir ke paas'))}`; }
const fullAddr = () => { const f = S.f; const po = f.npo || ''; return [f.naddr, po, f.ncity && !po.includes(f.ncity) ? f.ncity : '', f.ndist, [f.nstate, f.npin].filter(Boolean).join(' - ')].map(x => String(x || '').trim()).filter(Boolean).join(', '); };
SCREENS.feerules = () => { const R = RULES(); const d = doctor(); const ef = (d.fees || {}).emergency || 0;
  if (S.repText === undefined) { S.repText = ''; api.act('v8_report', {}).then(r => { S.repText = r.text || ''; draw(); }).catch(() => { }); }
  const tog = (k, on) => `<button class="tgl ${on ? 'on' : ''}" onclick="A.rule({${k}:${!on}})" aria-pressed="${on}"></button>`;
  const time = (k) => `<input class="in" type="time" value="${esc(R[k])}" style="width:150px" onchange="A.rule({${k}:this.value})">`;
  return [H('Charges that apply on their own', 'Apne aap lagne wale charge'), H('Reception does not have to remember these — the software adds them.', 'Receptionist ko yaad nahi rakhna — software khud jodta hai.'), `
  <div class="grid" style="gap:16px;max-width:820px">
    <div class="card pad"><div class="rhead"><div><b>${H('Registration charge', 'Registration charge')}</b><div class="sm">${H('Added on the first visit (and again when it runs out). 0 = no registration charge.', 'Pehli visit pe judta hai (aur validity khatam hone pe dobara). 0 = koi charge nahi.')}</div></div></div>
      <div class="rrow"><span>${H('Amount', 'Kitna')}</span><div style="display:flex;gap:8px;align-items:center">₹ <input class="in" inputmode="numeric" style="width:110px" value="${R.regFee || ''}" placeholder="0" onchange="A.rule({regFee:Number(this.value)||0})"></div></div>
      <div class="rrow"><span>${H('Valid for', 'Kab tak valid')}</span><div class="seg"><button class="${R.regValid !== 'life' ? 'on' : ''}" onclick="A.rule({regValid:'year'})">${H('1 year', '1 saal')}</button><button class="${R.regValid === 'life' ? 'on' : ''}" onclick="A.rule({regValid:'life'})">${H('Lifetime', 'Hamesha')}</button></div></div></div>
    <div class="card pad"><div class="rhead"><div><b>${H('Emergency fee after hours', 'Time ke baad emergency fees')}</b><div class="sm">${H('In these hours the token guide picks Emergency on its own. Reception can still switch it off.', 'Is time mein token guide khud Emergency chun leta hai. Receptionist chahe to hata sakti hai.')}</div></div>${tog('emerOn', R.emerOn)}</div>
      ${R.emerOn ? `<div class="rrow"><span>${H('From – to', 'Kab se – kab tak')}</span><div style="display:flex;gap:8px;align-items:center">${time('emerFrom')} – ${time('emerTo')}</div></div>
      <div class="rrow"><span>${H('Whole Sunday', 'Poora Sunday')}</span>${tog('emerSun', R.emerSun)}</div>
      <div class="rrow"><span>${H('Emergency fee', 'Emergency fees')}</span><span>${ef ? `<b>${rs(ef)}</b> · ` : `<b style="color:var(--warn)">${H('not set', 'set nahi')}</b> · `}<button class="link" onclick="A.go('doctors')">${H('set per doctor', 'har doctor ki alag set karo')} →</button></span></div>` : ''}</div>
    <div class="card pad"><div class="rhead"><div><b>${H("Owner's night report on WhatsApp", 'Owner ko raat ka hisaab WhatsApp pe')}</b><div class="sm">${H('Patients, money by mode and department, receipt numbers, refunds, dues — every day.', 'Patient, paisa (cash/UPI, department wise), receipt number, refund, baaki — roz.')}</div></div></div>
      <div class="rrow"><span>${H('Send at', 'Kab bhejein')}</span>${time('reportAt')}</div>
      <div class="rrow"><span>${H('To', 'Kisko')}</span><span>${(L().ownerPhones || []).length ? esc(L().ownerPhones.map(fmtPhone).join(', ')) : H("Owner's login number", 'Owner ka login number')} · <button class="link" onclick="A.go('wa')">${H('change', 'badlo')}</button></span></div>
      <div class="rrow"><span>${H('Also by email', 'Email pe bhi')}</span><span>${(L().mail || {}).set ? esc((L().mail.to || []).join(', ')) + ' · ' : ''}<button class="link" onclick="A.set('mailOpen',${!S.mailOpen})">${(L().mail || {}).set ? H('change', 'badlo') : H('set up', 'set karo')}</button></span></div>
      ${S.mailOpen ? `<div class="mailbox"><div class="sm">${H('Use the clinic Gmail with an "app password" (Google account → Security → App passwords). The owner types the password; it is never shown again.', 'Clinic ka Gmail aur uska "app password" (Google account → Security → App passwords). Password owner khud likhe; dobara kabhi nahi dikhta.')}</div>
        <div class="grid" style="grid-template-columns:1fr 1fr;gap:10px;margin-top:8px">
          <div class="fld"><label>${H('Send to (email)', 'Kisko (email)')}</label><input class="in" id="ml_to" value="${esc(((L().mail || {}).to || []).join(', '))}" placeholder="owner@gmail.com"></div>
          <div class="fld"><label>${H('From account', 'Kis account se')}</label><input class="in" id="ml_user" value="${esc((L().mail || {}).user || '')}" placeholder="clinic@gmail.com"></div>
          <div class="fld"><label>${H('App password', 'App password')}</label><input class="in" id="ml_pass" type="password" autocomplete="new-password" placeholder="${(L().mail || {}).set ? '••••••••' : ''}"></div>
          <div class="fld"><label>${H('Mail server', 'Mail server')}</label><input class="in" id="ml_host" value="${esc((L().mail || {}).host || 'smtp.gmail.com')}"></div></div>
        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:10px"><button class="btn2" onclick="A.run('v8_report',{email:true},'${H('Test email sent.', 'Test email chala gaya.')}')">${H('Send test email', 'Test email bhejo')}</button><button class="btn" onclick="A.mailSave()">${H('Save', 'Save')}</button></div></div>` : ''}
      <pre class="repprev">${esc(S.repText || H('Making the preview…', 'Preview ban raha hai…'))}</pre>
      <div style="display:flex;justify-content:flex-end;gap:10px"><button class="btn2" onclick="S.repText=undefined;draw()">${H('Refresh', 'Dobara dekho')}</button><button class="btn" onclick="A.run('v8_report',{send:true},'${H('Sent to the owner WhatsApp.', 'Owner ke WhatsApp pe bhej diya.')}')">${H('Send now (test)', 'Abhi bhejo (test)')}</button></div></div>
  </div>`];
};
SCREENS.classic = () => { setTimeout(() => go('home')); return ['', '', '']; }; // 0.9.38: the old full view no longer opens from inside the app (one app, one look)
A.rule = r => A.run('v8_cfg', { cfg: { rules: r } }, H('Saved.', 'Save ho gaya.'));
A.mailSave = async () => { const v = id => (document.getElementById(id) || {}).value || ''; const r = await A.run('v8_cfg', { cfg: { mail: { to: v('ml_to'), user: v('ml_user'), host: v('ml_host') || 'smtp.gmail.com', port: 465, ...(v('ml_pass') ? { pass: v('ml_pass') } : {}) } } }, H('Email saved.', 'Email save ho gaya.')); if (r) { S.mailOpen = false; draw(); } };
SCREENS.settings = () => { const ok2 = id => !window.CD_allowed || window.CD_allowed(id);
  return [H('Clinic settings', 'Clinic settings'), H('Set once — change any time. Every change is in the change log.', 'Ek baar set karo — kabhi bhi badlo. Har badlaav change log mein.'), `<div class="morepg">${[
  ['clinic', '⌂', H('Clinic & brand', 'Clinic aur brand'), H('Name, address, logo, UPI ID, bill number', 'Naam, pata, logo, UPI ID, bill number')], ['doctors', '⚕', H('Doctors, fees & timings', 'Doctor, fees, timing'), H('Details, fees, hours, leave, rates', 'Details, fees, timing, chhutti, rates')],
  ['team', '⚿', H('Staff & logins', 'Staff aur login'), H('Add people with their details and password', 'Log jodo — details aur password ke saath')], ['staff', '⚙', H('Permissions', 'Permission'), H('What each one can do', 'Kaun kya kar sakta hai')], ['prices', '☰', H('Service master', 'Service master'), H('Services, GST, HSN, departments', 'Services, GST, HSN, department')],
  ['rates', '₹', H('Service charges', 'Service rates'), H('Rates per branch and TPA', 'Branch aur TPA ke rates')], ['branches', '⌖', H('Branches', 'Branch'), H('Second clinic, address, GST', 'Dusra clinic, pata, GST')],
  ['beds', '▭', H('Beds & wards', 'Bed aur ward'), H('For IPD / daycare', 'IPD / daycare ke liye')], ['labfmt', '⎙', H('Lab report formats', 'Lab report format'), H('Tests, normal ranges', 'Test, normal range')], ['nabh', '✓', H('NABH readiness', 'NABH taiyaari'), H('Checklist: what is done, what is left', 'Kya ho gaya, kya baaki hai')],
  ['lists', '≡', H('Lists', 'Lists'), H('Choices staff see', 'Staff ko dikhne wale options')], ['forms', '▤', H('Forms', 'Forms'), H('Referral letter, assessments — filled on the pad', 'Referral letter, assessment — pad par bharo')], ['setupfile', '⇪', H('Setup file', 'Setup file'), H('Save masters · use in the next hospital', 'Masters save karo · agle hospital mein lagao')], ['rxsetup', '℞', H('Prescription pad', 'Parchi setup'), H('Language, sets, voice', 'Bhasha, sets, voice')],
  ['waconnect', '✆', H('WhatsApp connect', 'WhatsApp connect'), H('Your WhatsApp Business number and keys', 'Aapka WhatsApp Business number aur keys')], ['wa', '✉', H('WhatsApp messages', 'WhatsApp message'), H('What patients get, and when', 'Patient ko kya aur kab jaata hai')], ['padset', '🖨', H('OPD ticket print', 'OPD ticket print'), H("Each doctor: clinic letterpad, own letterpad or letterhead picture", 'Har doctor: clinic letterpad, apna letterpad ya letterhead photo')], ['print', '⎙', H('Printing', 'Printing'), H('Bill, slip, prescription', 'Bill, parchi, prescription')],
  ['abdm', '⛨', H('ABDM / ABHA', 'ABDM / ABHA'), H('Government health ID', 'Sarkari health ID')], ['lan', '⇆', H('Add another computer', 'Doosra computer jodo'), H('3 steps, no IP address', '3 kadam, koi IP nahi')],
  ['offline', '⇅', H('Offline & backups', 'Offline aur backup'), H('PIN sign-in, back up now', 'PIN sign-in, abhi backup')], ['import', '⇪', H('Import old patients', 'Purane patient laao'), H('From Excel / CSV', 'Excel / CSV se')],
  ['addons', '⊞', H('Add-ons', 'Add-ons'), H('Turn parts on or off', 'Hisse on/off karo')], ['setup7', '⚙', H('Clinic setup & masters', 'Clinic setup aur masters'), H('The 7 setup steps, doctors, staff, computers, change log', '7 setup kadam, doctor, staff, computer, badlav')], ['setup5', '▣', H('Main computer overview', 'Main computer overview'), H('Computers, people, backups at a glance', 'Computer, log, backup ek nazar mein')], ['control', '⛨', H('Plan & licence', 'Plan aur licence'), H('What this clinic has, valid till, renew', 'Kya-kya hai, kab tak, renew')], ['feerules', '₹', H('Registration, emergency, night report', 'Registration, emergency, raat ka hisaab'), H('Charges that apply on their own', 'Apne aap lagne wale charge')]].filter(([k]) => ok2(k)).map(([k, i, t, d]) => `<button onclick="A.go('${k}')"><i>${i}</i><div><b>${t}</b><span>${d}</span></div></button>`).join('')}</div>`]; };

/* ================= Take payment (list of people who have not paid) ================= */
SCREENS.payq = () => { const up = unpaid();
  return [H('Take payment', 'Paisa lena hai'), `${up.length} ${H('not paid yet', 'logon ka paisa baaki')}`, up.length ? `<div class="card">${up.map(v => `<div class="row" style="padding:16px 22px"><div class="tk" style="font-size:22px">${esc(v.tok)}</div><div class="g"><span class="nm" style="font-size:20px">${esc(nm(v))}</span><span class="sm">${KINDH(v.kind)} · ${payState(v).s === 'later' ? H('chose to pay later', 'baad mein dene ko kaha') : H('no bill yet', 'bill nahi bana')}</span></div><button class="btn" style="height:48px" onclick="A.go('paylo',{payK:'${v.k}'})">${H('Take payment', 'Paisa lo')}</button></div>`).join('')}</div>`
    : `<div class="card pad" style="text-align:center;padding:40px"><span class="stamp">${H('All paid', 'Sabne de diya')}</span><div class="hint" style="margin-top:10px">${H("Everyone in today's queue has paid.", 'Aaj ki line mein sabka paisa aa gaya.')}</div></div>`]; };

/* ================= New patient: the 4-step guide ================= */
/* 0.9.40 (Alok, 29 Nov): with 2+ doctors the first question is which doctor — nothing picked in advance. Doctors giving their own token skip it. */
const needDoc = () => role() !== 'doctor' && docsHere().filter(d => d.active !== false).length > 1;
const W = () => S.w || (S.w = { step: 'phone', ph: '' }); // 1 Dec 2026 (Alok): the doctor is chosen in the details step, not on a screen of its own first
function wDocStep() {
  const ds = docsHere().filter(d => d.active !== false);
  return `<button class="cback" onclick="A.go('home')">← Home</button>${steps(1)}<div class="wq">${H('Which doctor?', 'Kis doctor ko dikhana hai?')}</div>
    <div style="display:grid;grid-template-columns:repeat(${Math.min(ds.length, 3)},minmax(0,1fr));gap:14px;max-width:900px;margin-top:16px">${ds.map(d => { const n = todayVisits().filter(v => v.doc === d.id && v.status === 'waiting').length;
      return `<button class="card" style="text-align:left;padding:20px 22px;cursor:pointer;${d.status !== 'in' ? 'opacity:.6' : ''}" onclick="A.wDocGo('${d.id}')"><b style="font-size:18px">${esc(d.short || d.name)}</b><div class="hint">${esc(d.dept || d.spec || '')}${d.room ? ' · ' + esc(/^room\b/i.test(d.room) ? d.room : 'Room ' + d.room) : ''}</div>
        <div class="hint" style="margin-top:8px">${d.status === 'in' ? `${n} ${H('waiting', 'line mein')}` : H('Out', 'Bahar')}</div></button>`; }).join('')}</div>`;
}
SCREENS.newp = () => { const w = W(); A.primary = () => A.wNext();
  return ['', '', `<div class="cwrap fade">${{ doc: wDocStep, phone: wPhone, who: wWho, new: wNew, why: wWhy, pay: wPay, done: wDone }[w.step]()}</div>`]; };
const steps = n => `<div class="wsteps">${[1, 2, 3, 4].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</div>`;
const backTo = (to, label = '← ' + H('Back', 'Wapas')) => `<button class="cback" onclick="A.wGo('${to}')">${label}</button>`;
function wPhone() {
  const w = W(); const d = digits(w.ph); const fam = d.length === 10 ? familyOf(d) : []; const part = d.length >= 5 && d.length < 10 ? findPeople(d).slice(0, 4) : [];
  setTimeout(() => { const i = $('#wph'); if (i && document.activeElement !== i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } });
  return `<button class="cback" onclick="A.go('home')">← Home</button>${steps(1)}
    <div class="wq">${H("Patient's mobile number?", 'Patient ka mobile number?')}</div><div class="hint" style="margin-bottom:16px">${H('Old patients and their family are found by themselves. No mobile?', 'Number daalte hi purane patient aur family khud mil jaayenge. Mobile nahi hai?')} <button class="link" onclick="A.wGo('new',{ph:''})">${H('Add without a number', 'Bina number ke jodo')}</button> · <button class="link" onclick="A.go('patients')">${H('Search by name', 'Naam se dhundho')}</button></div>
    <div style="display:grid;grid-template-columns:1fr 300px;gap:30px;align-items:start">
      <div><div class="phonebox"><select class="ccsel" aria-label="Country code" onchange="A.wCc(this.value)" style="border:0;background:none;font:inherit;font-weight:600;padding:0 4px">${CCS.map(([c, l]) => `<option value="${c}" ${(W().cc || '91') === c ? 'selected' : ''}>${l} +${c}</option>`).join('')}</select><input id="wph" value="${esc(d.replace(/^(\d{5})(\d)/, '$1 $2'))}" inputmode="numeric" maxlength="11" placeholder="98xxx xxxxx" oninput="A.wPh(this.value)" onkeydown="if(event.key==='Enter')A.wNext()"></div>
        ${fam.length ? `<div class="card fade" style="margin-top:16px;padding:16px 20px;display:flex;gap:14px;align-items:center;background:var(--soft);border-color:var(--al)"><div style="flex:1"><b>${H('This number has come before', 'Ye number pehle aaya hai')}</b><div class="hint">${fam.map(f => esc(f.name)).join(', ')}</div></div><button class="btn" onclick="A.wNext()">${H('Next', 'Aage')} →</button></div>`
          : d.length === 10 ? `<div class="card fade" style="margin-top:16px;padding:16px 20px;display:flex;gap:14px;align-items:center"><div style="flex:1"><b>${H('New number', 'Naya number')}</b><div class="hint">${H(`No one has come from +91 ${fmtPhone(d)} before`, `+91 ${fmtPhone(d)} se pehle koi nahi aaya`)}</div></div><button class="btn" onclick="A.wNext()">${H('Add patient', 'Patient jodo')} →</button></div>`
          : part.length ? `<div class="card" style="margin-top:16px">${part.map(p => `<div class="row" onclick="A.wPick('${p.id}')"><div class="av">${esc(initials(p.name))}</div><div class="g"><span class="nm">${esc(p.name)}</span><span class="sm">+91 ${fmtPhone(p.phone)}</span></div><span class="btn3">Select</span></div>`).join('')}</div>` : ''}
        <div class="tip" style="margin-top:16px">${H('Type on the keyboard or tap the numbers. Enter = Next.', 'Keyboard se type karo ya number dabao. Enter = Aage.')}</div></div>
      <div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '⌫', 0, '✓'].map(k => `<button class="${k === '✓' ? 'go' : ''}" onclick="A.wKey('${k}')">${k}</button>`).join('')}</div></div>`;
}
function wWho() {
  const w = W(); const fam = familyOf(w.ph);
  return `${backTo('phone')}${steps(2)}<div class="wq">${H('Who has come?', 'Kaun aaya hai?')}</div><div class="hint" style="margin-bottom:16px">${fam.length} ${fam.length > 1 ? 'people use' : 'person uses'} +91 ${fmtPhone(w.ph)} — tap the right one</div>
    <div class="faces">${fam.map(p => { const q = todayVisits().find(v => v.pid === p.id && ['waiting', 'cabin', 'booked'].includes(v.status)); const lv = lastVisit(p.id);
      return `<button class="face" onclick="${q ? `A.go('opd',{sel:'${q.k}'})` : `A.wPick('${p.id}')`}"><div class="av">${esc(initials(p.name))}</div><b>${esc(p.name)}</b><span>${esc([p.age ? p.age : '', SEX[p.sex] || '', p.rel].filter(Boolean).join(' · '))}</span><span style="margin-top:6px">${q ? `<span class="tag a">Already in queue · ${esc(q.tok)}</span>` : lv ? 'Last: ' + dayText(lv.date, T()) : 'No visit yet'}</span></button>`; }).join('')}
      <button class="face" onclick="A.wGo('new')"><div class="av" style="background:#fff;border:2px dashed var(--al)">＋</div><b>${H('Someone else', 'Koi aur')}</b><span>${H('New person on this number', 'Isi number par naya')}</span></button></div>`;
}
/* approved P1-6 (28 Nov): country code. Indian numbers get WhatsApp; a foreign number is kept on the file (no WhatsApp) */
const CCS = [['91', '🇮🇳'], ['977', '🇳🇵'], ['880', '🇧🇩'], ['94', '🇱🇰'], ['971', '🇦🇪'], ['966', '🇸🇦'], ['1', '🇺🇸'], ['44', '🇬🇧'], ['61', '🇦🇺']];
const TITLES = ['Mr', 'Mrs', 'Ms', 'Miss', 'Master', 'Baby', 'Dr'];
/** approved P1-1 (28 Nov): while typing a new name, people already in the clinic with a similar name (any number) — tap if it's the same person. */
function nameSuggHtml(v) { const q = String(v || '').trim(); if (q.length < 3) return '';
  const hits = findPeople(q).filter(p => !p.arch && p.name).slice(0, 4); if (!hits.length) return '';
  return `<div class="pa-sugg"><div class="hint" style="padding:8px 14px 0">${H("Already in the clinic — tap if it's the same person", 'Clinic mein pehle se — wahi hain to tap karein')}</div>${hits.map(p => { const lv = lastVisit(p.id); return `<div class="row" style="padding:10px 14px"><div class="av">${esc(initials(p.name))}</div><div class="g"><span class="nm">${esc(p.name)}</span><span class="sm">${esc([p.age ? p.age + ' ' + (p.sex || '') : '', p.phone ? '+91 ' + fmtPhone(p.phone) : '', lv ? 'last visit ' + dayText(lv.date, T()) : ''].filter(Boolean).join(' · '))}</span></div><button class="btn3" onclick="A.wPick('${p.id}')">${H('Same person', 'Wahi hain')}</button></div>`; }).join('')}</div>`; }
const TITLE_SEX = { Mr: 'M', Master: 'M', Mrs: 'F', Ms: 'F', Miss: 'F' };
/* names as people write them on paper: "raju kumar" → "Raju Kumar" (feedback: "apne aap capital") */
export const capName = v => String(v || '').replace(/\s+/g, ' ').trim().toLowerCase().replace(/(^|[\s.'-])([a-z])/g, (m, a, c) => a + c.toUpperCase());
function wNew() {
  const w = W(); const fam = w.ph ? familyOf(w.ph) : [];
  if (S.f.sex === undefined) S.f.sex = ''; if (!S.f.src) S.f.src = 'Walk-in'; if (!S.f.ageU) S.f.ageU = 'Y'; if (!S.f.gRel) S.f.gRel = 'C/O';
  const refs = [...new Set([...((L().mst || {}).refdoc || []).filter(r => r.active !== false).map(r => r.name), ...(L().refDocs || []).map(r => r.name || r), ...(L().patients || []).map(p => p.refby).filter(Boolean)])].slice(0, 200);
  setTimeout(() => { const i = $('#f_nname'); if (i && !i.value && document.activeElement !== i) i.focus(); });
  return `${backTo(fam.length ? 'who' : 'phone')}${steps(2)}<div class="wq">${H('New patient', 'Naya patient')}</div><div class="hint" style="margin-bottom:16px">${H('Name, age, sex and address are needed. The rest can wait.', 'Naam, umar, ladka/ladki aur pata zaroori. Baaki baad mein bhi.')}${w.ph ? ` · +91 ${fmtPhone(w.ph)}` : ''}</div>
    <div class="card" style="padding:24px;display:grid;gap:16px;max-width:860px;position:relative">
      <button class="btn3 npphoto" style="position:absolute;right:24px;top:24px;display:inline-flex;align-items:center;gap:6px" onclick="A.camOpen('__new','photo')">${W().photo ? `<img src="${W().photo}" style="width:24px;height:24px;border-radius:12px;object-fit:cover">` : icon('camera', 15)} ${W().photo ? H('Photo ✓', 'Photo ✓') : H('Photo', 'Photo')}</button>
      <div class="fld"><label>${H('Title', 'Title')}</label><div class="chips">${TITLES.map(t => `<button class="chip ${S.f.title === t ? 'on' : ''}" onclick="A.wTitle('${t}')">${t}</button>`).join('')}</div></div>
      <div class="fld"><label>${H('Full name *', 'Poora naam *')}</label>${inp('nname', H('As they say it', 'Jaise wo bolte hain'), 'autocomplete="off" style="height:56px;font-size:20px;text-transform:capitalize" oninput="A.field(\'nname\',this.value);A.nameSugg(this.value)"')}<div id="nsugg">${nameSuggHtml(S.f.nname)}</div></div>
      <div style="display:grid;grid-template-columns:auto ${S.f.ageMode === 'dob' ? '200px' : '130px 1fr'} 1fr;gap:16px;align-items:end"><div class="fld"><label>&nbsp;</label><div class="seg"><button class="${S.f.ageMode !== 'dob' ? 'on' : ''}" onclick="A.field('ageMode','age',true)">${H('Age', 'Umar')}</button><button class="${S.f.ageMode === 'dob' ? 'on' : ''}" onclick="A.field('ageMode','dob',true)">${H('Date of birth', 'Janm tithi')}</button></div></div>
        ${S.f.ageMode === 'dob' ? `<div class="fld"><label>${H('Date of birth *', 'Janm tithi *')}</label><input class="in" type="date" id="f_ndob" max="${T()}" value="${esc(S.f.ndob || '')}" style="height:56px;font-size:18px" onchange="A.field('ndob',this.value)"></div>`
        : `<div class="fld"><label>${H('Age *', 'Umar *')}</label>${inp('nage', '', 'inputmode="numeric" style="height:56px;font-size:20px"')}</div>
        <div class="fld"><label>&nbsp;</label>${chips('ageU', [['Y', H('Years', 'Saal')], ['M', H('Months', 'Mahine')], ['D', H('Days', 'Din')]])}</div>`}
        <div class="fld"><label>${H('Sex *', 'Ladka / ladki *')}</label>${chips('sex', [['F', H('Female', 'Mahila')], ['M', H('Male', 'Purush')], ['O', H('Other', 'Anya')]])}</div></div>
      <div style="display:grid;grid-template-columns:auto 1fr;gap:16px;align-items:end"><div class="fld"><label>${H('Guardian', 'Guardian')}</label>${chips('gRel', [['C/O', 'C/O'], ['S/O', 'S/O'], ['W/O', 'W/O'], ['D/O', 'D/O']])}</div>
        <div class="fld"><label>${H('Guardian / relative name', 'Guardian / rishtedaar ka naam')}</label>${inp('gname', H('Father, husband…', 'Pita, pati…'), 'autocomplete="off" style="text-transform:capitalize"')}</div></div>
      ${docPick()}
      ${addrBlock()}
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px"><div class="fld"><label>${H('Referred by doctor', 'Kisne bheja (doctor)')}</label><input class="in" id="f_refby" list="refl" value="${esc(S.f.refby || '')}" placeholder="${H('Not referred', 'Kisi ne nahi')}" oninput="A.field('refby',this.value)"><datalist id="refl">${refs.map(r => `<option value="${esc(r)}">`).join('')}</datalist></div>
        <div class="fld"><label>${H('Second phone', 'Doosra phone')}</label>${inp('nph2', '', 'inputmode="numeric"')}</div></div>
      ${((L().mst || {}).patcat || []).filter(c => c.active !== false).length > 1 ? `<div class="fld"><label>${H('Patient category', 'Patient category')}</label>${chips('pcat', ((L().mst || {}).patcat || []).filter(c => c.active !== false).map(c => [c.name, c.name + (c.disc ? ' · ' + c.disc + '%' : '')]))}</div>` : ''}
      ${fam.length ? `<div class="fld"><label>${H('Relation to', 'Rishta —')} ${esc(fam[0].name.split(' ')[0])}</label>${chips('rel', ['Spouse', 'Child', 'Parent', 'Sibling', 'Other'])}</div>` : ''}
      <div class="fld"><label>${H('How did they hear of us? (optional)', 'Humare baare mein kaise pata chala? (zaroori nahi)')}</label>${chips('src', ((L().lists || {}).src || ['Walk-in']).map(x => [x, x]))}</div>
      <details class="pa-fold" ${S.f.idOpen ? 'open' : ''} ontoggle="S.f.idOpen=this.open"><summary>${H('ID numbers', 'ID number')} <span class="sm" style="display:inline;font-weight:400">· ${H('optional', 'zaroori nahi')}</span></summary>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><div class="fld"><label>${H('Old file no.', 'Purana file no.')}</label>${inp('noldid', H('From your old register', 'Purane register se'))}</div><div class="fld"><label>${H('ABHA number', 'ABHA number')}</label>${inp('nabha', H('14 digits', '14 ank'), 'inputmode="numeric"')}</div>
        <div class="fld"><label>${H('ABHA address', 'ABHA address')}</label>${inp('nabhaaddr', 'name@abdm')}</div><div class="fld"><label>${H('Passport no. · foreign patients', 'Passport no. · videshi patient')}</label>${inp('npass', '', 'style="text-transform:uppercase"')}</div></div></details></div>
    <div style="display:flex;justify-content:flex-end;margin-top:20px;max-width:860px"><button class="btn" onclick="A.wNext()">${H('Next', 'Aage')} →</button></div>`;
}
function feeFor(kind) { const tr = L().treatments || []; const f = n => tr.find(t => t.n.toLowerCase() === n);
  const dd = S.w && S.w.doc && (L().doctors || []).find(d => d.id === S.w.doc); // 0.9.40 fix: was S.wiz (undefined), which broke the guide once a doctor was picked // a doctor picked in the guide: that doctor's own fees
  if (dd && dd.fees && (kind === 'new' ? dd.fees.new : dd.fees.follow)) return { n: kind === 'new' ? 'Consultation' : 'Follow-up consult', p: kind === 'new' ? dd.fees.new : dd.fees.follow, g: 0 };
  const it = kind === 'follow' ? (f('follow-up consult') || f('consultation')) : f('consultation') || tr[0]; return it ? { n: it.n, p: it.p, g: it.gst || 0 } : { n: 'Consultation', p: L().fee || 0, g: 0 }; }
/* ---------- adviser call 21 Nov: registration charge, visit type, emergency hours, confirm before saving ---------- */
const RULES = () => Object.assign({ regFee: 0, regValid: 'year', emerOn: false, emerFrom: '20:00', emerTo: '08:00', emerSun: true }, L().rules || {});
const toMin = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
/** Is it emergency time now (after hours, or Sunday)? Returns the reason, or ''. */
export function emerNow() { const R = RULES(); if (!R.emerOn) return ''; const m = clock(); const f = toMin(R.emerFrom), t = toMin(R.emerTo);
  const late = f > t ? (m >= f || m < t) : (m >= f && m < t); const sun = R.emerSun && new Date(T() + 'T12:00:00').getDay() === 0;
  return late ? H(`After ${R.emerFrom}`, `${R.emerFrom} ke baad`) : sun ? H('Sunday', 'Sunday') : ''; }
/** Registration charge needed? (first visit, or the year is over) */
const needReg = p => { const R = RULES(); return R.regFee > 0 && (!p || !p.regTill || p.regTill < T()); };
const regItem = () => ({ n: 'Registration', p: RULES().regFee, g: 0, reg: true });
function emerFee() { const dd = (L().doctors || []).find(d => d.id === (W().doc || curDocId())) || doctor(); const tr = (L().treatments || []).find(t => /^emergency consult$/i.test(t.n));
  const p = (dd.fees || {}).emergency || (tr && tr.p) || 0; return p ? { n: 'Emergency consult', p, g: 0 } : null; }
const VTN = { new: ['New', 'Naya'], revisit: ['Revisit', 'Revisit'], renew: ['Renew', 'Renew'], emergency: ['Emergency', 'Emergency'], proc: ['Procedure', 'Treatment'] };
const vtName = k => VTN[k] ? H(VTN[k][0], VTN[k][1]) : '';
/** One clear "check before saving" sheet: patient, numbers, every charge, discount, payable, paid now, due. Enter = save. */
MODALS.mconfirm = () => { const c = S.mc; if (!c) return ''; setTimeout(() => { const b = document.getElementById('mcok'); b && b.focus(); }, 30);
  const row = (l, v, cls = '') => `<div class="mcr ${cls}"><span>${l}</span><b>${v}</b></div>`;
  return `<div class="mbox mconf" style="width:470px"><div class="mch"><span class="sm">${H('Check once, then save', 'Ek baar dekh lo, phir save')}</span><b>${esc(c.name)}</b><span class="sm">${esc(c.sub)}</span></div>
    <div class="mcb">${c.items.map(i => row(esc(i.n), rs(i.p))).join('')}
      ${c.disc ? row(H('Discount', 'Discount') + (c.discWhy ? ` <i class="sm">(${esc(c.discWhy)})</i>` : ''), '− ' + rs(c.disc), 'neg') : ''}
      ${c.round ? row(H('Round off', 'Round off'), (c.round > 0 ? '+ ' : '− ') + '₹' + Math.abs(c.round).toFixed(2)) : ''}      <div class="mcline"></div>${row(H('Payable', 'Dena hai'), rs(c.payable), 'big')}
      ${row(H('Paying now', 'Abhi diya') + (c.mode ? ` · ${esc(c.mode)}` : ''), rs(c.paid), 'ok')}${c.due ? row(H('Due', 'Baaki'), rs(c.due), 'warn') : ''}</div>
    <div class="sm" style="padding:0 22px 4px">${esc(c.note || '')}</div>
    <div class="foot"><button class="btn2" onclick="S.mc=null;A.modal(null)">← ${H('Back, change', 'Wapas, badlo')}</button><button class="btn" id="mcok" onclick="const f=S.mc.ok;S.mc=null;A.modal(null);f()">${H('Save', 'Theek hai, save')} <kbd class="kw">Enter</kbd></button></div></div>`; };
A.mconfirm = (c, ok) => { S.mc = { ...c, ok }; A.modal('mconfirm'); };
/* feedback 21 Nov: give the token for any doctor (not only the one chosen in the top bar), with department and room */
function docPick() { const ds = docsHere().filter(d => d.active !== false); if (ds.length < 2 || role() === 'doctor') return '';
  const cur = W().doc || ''; const groups = {}; ds.forEach(d => { const k = d.dept || d.spec || H('Doctors', 'Doctors'); (groups[k] = groups[k] || []).push(d); });
  const chip = d => { const n = todayVisits().filter(v => v.doc === d.id && v.status === 'waiting').length;
    return `<button class="chip ${cur === d.id ? 'on' : ''}" style="${d.status && d.status !== 'in' ? 'opacity:.55' : ''}" onclick="A.wDoc('${d.id}')">${esc(d.short || d.name)}<span class="sm" style="margin-left:6px;opacity:.75">${d.status && d.status !== 'in' ? H('out', 'bahar') : n + ' ' + H('waiting', 'line')}</span></button>`; };
  return `<div class="fld" style="margin-bottom:16px"><label>${H('Which doctor?', 'Kis doctor ko dikhana hai?')}</label>${Object.entries(groups).map(([g, list]) => `<div style="margin:6px 0 2px;font-size:12.5px;color:var(--mute,#6B7280)">${esc(g)}</div><div class="chips">${list.map(chip).join('')}</div>`).join('')}</div>`; }
/* like their "Valid revisit — day 2 of 15" / "validity expired — renew" line */
function validity(p, free) { if (!p) return ''; const fd = L().freeDays || 0; if (!fd) return '';
  const lv = lastVisit(p.id); if (!lv) return '';
  if (free) { const day = Math.max(1, Math.round((new Date(T()) - new Date(free.from)) / 864e5) + 1);
    return `<div class="valid ok">✓ ${H(`Free revisit — day ${day} of ${fd}, valid till ${dayText(free.till, T())}`, `Free revisit — din ${day} of ${fd}, ${dayText(free.till, T())} tak valid`)}</div>`; }
  const wd = W().doc || curDocId(); const other = docsHere().length > 1 ? freeTill(p.id) : null; // 0.9.40: free with another doctor only
  if (other) { const b = billsOf(p.id).find(x => x.total > 0 && x.items.some(i => i.cat === 'consult')); const od = b && b.doc && b.doc !== wd ? docsHere().find(d => d.id === b.doc) : null;
    if (od) return `<div class="valid warn">⏱ ${H(`Free revisit is with ${od.short || od.name} only — a visit with ${(docsHere().find(d => d.id === wd) || doctor()).short || 'this doctor'} is charged`, `Free revisit sirf ${od.short || od.name} ke saath — ${(docsHere().find(d => d.id === wd) || doctor()).short || 'is doctor'} ki fees lagegi`)}</div>`; }
  if (!billsOf(p.id).some(x => x.total > 0 && x.items.some(i => i.cat === 'consult'))) return `<div class="valid warn">⏱ ${H('No paid visit yet, so no free revisit', 'Abhi tak koi paid visit nahi, isliye free revisit nahi')}</div>`;
  return `<div class="valid warn">⏱ ${H(`Last visit ${dayText(lv.date, T())} — the ${fd}-day validity is over, the follow-up fee applies`, `Pichhli baar ${dayText(lv.date, T())} — ${fd} din ki validity khatam, follow-up ki fees lagegi`)}</div>`; }
function wWhy() {
  const w = W(); const p = w.pid ? patient(w.pid) : null; const free = p ? freeTill(p.id, W().doc || curDocId()) : null; const nf = feeFor('new'), ff = feeFor('follow');
  const procs = (L().treatments || []).filter(t => !/consult/i.test(t.n));
  return `${backTo(p && w.ph ? 'who' : w.pid ? 'phone' : 'new')}${steps(3)}<div class="wq">${H('Why have they come?', 'Kyun aaye hain?')}</div><div class="hint" style="margin-bottom:16px">${esc(p ? p.name : S.f.nname || '')}${p && lastVisit(p.id) ? ' · last visit ' + dayText(lastVisit(p.id).date, T()) : ''}</div>
    ${w.docInNew ? '' : docPick()}${validity(p, free)}${emerNow() ? `<div class="valid warn">${H(`${emerNow()} — emergency fee applies (${rs((emerFee() || {}).p || 0)})`, `${emerNow()} — emergency fees lagegi (${rs((emerFee() || {}).p || 0)})`)}</div>` : ''}${needReg(p) ? `<div class="valid">${H(`Registration ${rs(RULES().regFee)} will be added — ${p && p.regTill ? 'the year is over' : 'first visit'}`, `Registration ${rs(RULES().regFee)} judega — ${p && p.regTill ? 'saal khatam' : 'pehli baar'}`)}${RULES().regValid === 'life' ? H(' (valid for life)', ' (hamesha ke liye)') : H(' (valid 1 year)', ' (1 saal valid)')}</div>` : ''}
    <div class="choices">
      <button class="choice" onclick="A.wWhy('new')"><b>${H('New problem', 'Nayi problem')}</b><span class="hint">${H('First time, or a new problem', 'Pehli baar ya nayi takleef')}</span><span class="price">${rs(nf.p)}</span></button>
      <button class="choice" ${p ? '' : 'disabled style="opacity:.5"'} onclick="A.wWhy('follow')"><b>${free ? H('Revisit (free)', 'Revisit (free)') : p && lastVisit(p.id) ? H('Renew (validity over)', 'Renew (validity khatam)') : H('Follow-up', 'Dobara dikhane')}</b><span class="hint">${free ? `Paid on ${dayText(free.from, T())} · free till ${dayText(free.till, T())}` : p ? H('Coming back for the same problem', 'Usi problem ke liye wapas') : H('Only for someone who came before', 'Sirf pehle aaye patient ke liye')}</span><span class="price ${free ? 'free' : ''}">${free ? 'Free' : rs(ff.p)}</span></button>
      <button class="choice ${w.kind === 'proc' ? 'on' : ''}" onclick="A.wWhy('proc')"><b>${H('Procedure / session', 'Treatment / session')}</b><span class="hint">Peel, laser, PRP, dressing…</span><span class="price">${procs.length ? 'from ' + rs(Math.min(...procs.map(t => t.p))) : '—'}</span></button>
      ${emerFee() ? `<button class="choice ${emerNow() ? 'on' : ''}" onclick="A.wWhy('emergency')"><b>${H('Emergency', 'Emergency')}</b><span class="hint">${H('Serious, or after hours', 'Serious, ya time ke baad')}</span><span class="price">${rs(emerFee().p)}</span></button>` : ''}</div>
    ${w.kind === 'proc' ? `<div class="card fade" style="margin-top:16px;padding:18px 22px"><b>${H('Which one?', 'Kaunsa?')}</b><div class="chips" style="margin-top:10px">${procs.map(t => `<button class="chip" onclick="A.wProc('${t.id}')">${esc(t.n)} · ${rs(t.p)}</button>`).join('')}</div></div>` : ''}
    ${free ? `<div class="tip" style="margin-top:18px">${H('Free follow-up found — the payment step is skipped.', 'Free follow-up mil gaya — paisa wala step skip ho jaayega.')}</div>` : ''}`;
}
function wPay() {
  const w = W(); const total = w.items.reduce((a, x) => a + x.p, 0); const c = mbCalc('reg', total);
  const label = c.m.mode === 'later' ? H('Give token · pay later', 'Token do · paisa baad mein') : c.due ? H(`${rs(c.paid)} received · ${rs(c.due)} due · give token`, `${rs(c.paid)} mila · ${rs(c.due)} baaki · token do`) : H(`${rs(c.paid)} received · give token`, `${rs(c.paid)} mila · token do`);
  return `${backTo('why')}${steps(4)}<div class="wq">${H('How will they pay?', 'Paisa kaise denge?')}</div><div class="hint" style="margin-bottom:14px">${vtName(w.vtype) ? `<span class="tag">${vtName(w.vtype)}</span> ` : ''}${esc(w.items.map(i => i.n + ' ' + rs(i.p)).join(' + '))}${w.autoEmer ? ` · <button class="link" onclick="A.wEmerOff()">${H('Not an emergency — normal fee', 'Emergency nahi — normal fees')}</button>` : ''}</div>
    ${moneyBox('reg', { sub: total, later: true })}
    <div style="display:flex;justify-content:flex-end;margin-top:20px"><button class="btn" id="wsubmit" onclick="A.wConfirm()">${label}</button></div>`;
}
function wDone() {
  const g = W().given;
  return `<div style="text-align:center;padding-top:10px"><span class="stamp">${H('Done!', 'Ho gaya!')}</span><div class="bigtok">${esc(g.tok)}</div><div style="font-size:26px;font-weight:600">${esc(g.name)}</div>${g.opd ? `<div class="hint mono" style="margin-top:6px">${esc(g.opd)}${g.rc && g.rc.length ? ' · ' + H('Receipt', 'Receipt') + ' ' + g.rc.map(esc).join(', ') : ''}</div>` : ''}
    <div class="hint" style="margin-top:4px">${H(`${g.ahead} ahead · about ${g.ahead * 9} minutes`, `${g.ahead} log aage · lagbhag ${g.ahead * 9} minute`)} · ${esc(doctor().name)}</div>
    <div class="card" style="display:inline-flex;gap:10px;align-items:center;padding:12px 18px;margin-top:18px;${g.sent ? 'background:var(--okb);border-color:#B9D3BF;color:var(--ok)' : ''}">${g.sent ? '✓ ' + H('Token sent on WhatsApp', 'WhatsApp par token bhej diya') : H('WhatsApp not sent (they have not messaged the clinic in 24 h) — give the printed slip', 'WhatsApp nahi gaya (24 ghante mein clinic ko message nahi kiya) — parchi print karke do')}</div>
    <div style="display:flex;gap:14px;justify-content:center;margin-top:26px"><button class="btn2" onclick="A.printOpd('${g.key}')">🖨 ${H('Print OPD ticket', 'OPD ticket print karo')}</button>${g.bill ? `<button class="btn2" onclick="A.modal('bill','${g.bill}')">${H('See bill', 'Bill dekho')}</button>` : ''}<button class="btn" onclick="A.wReset();A.go('newp')">${H('Next patient', 'Agla patient')} →</button></div>
    <div><button class="cback" style="margin-top:18px" onclick="A.wReset();A.go('home')">← ${H('Home', 'Home')}</button></div></div>`;
}
Object.assign(A, {
  wReset() { S.w = { step: 'phone', ph: '' }; /* 1 Dec 2026: doctor is picked inside the details step */ for (const k of Object.keys(S.f)) if (/^(n|sp_|rel|sex|src|ageMode|idOpen)/.test(k)) delete S.f[k]; },
  wGo(step, x = {}) { Object.assign(W(), { step }, x); draw(); },
  wCc(c) { W().cc = c; draw(); },
  nameSugg(v) { const el = document.getElementById('nsugg'); if (el) el.innerHTML = nameSuggHtml(v); },
  wPh(v) { W().ph = digits(v).slice(0, (W().cc || '91') === '91' ? 10 : 13); const d = W().ph; if (d.length === 10 || d.length === 5 || d.length < 5) draw(); },
  wKey(k) { const w = W(); if (k === '⌫') w.ph = w.ph.slice(0, -1); else if (k === '✓') return A.wNext(); else if (w.ph.length < 10) w.ph += k; draw(); },
  wPick(id) { const p = patient(id); Object.assign(W(), { step: 'why', pid: id, ph: p.phone || W().ph, kind: '', docInNew: false }); draw(); },
  wNext() { const w = W();
    if (w.step === 'phone') { if ((w.cc || '91') !== '91') { if (w.ph.length < 6) { toast('Type the full number.', true); return; } return A.wGo('new', { pid: null, intl: '+' + w.cc + ' ' + w.ph }); }
      if (w.ph.length !== 10) { toast('Type all 10 digits of the mobile number.', true); return; } A.wGo(familyOf(w.ph).length ? 'who' : 'new', { pid: null }); }
    else if (w.step === 'new') { const miss = !String(S.f.nname || '').trim() ? H("Write the patient's name.", 'Patient ka naam likho.') : (S.f.ageMode === 'dob' ? !S.f.ndob : !Number(S.f.nage)) ? H('Write the age or date of birth.', 'Umar ya janm tithi likho.') : !S.f.sex ? H('Choose male / female.', 'Ladka / ladki chuno.') : '';   // 29 Nov 2026 (Alok): address is optional — fill it when the patient gives it
      if (miss) { toast(miss, true); return; } if (needDoc() && docPick() && !w.doc) { toast(H('Choose the doctor.', 'Doctor chuniye.'), true); return; } A.wGo('why', { pid: null, docInNew: true }); }
    else if (w.step === 'pay') A.wConfirm(); },
  wWhy(kind) { const w = W(); if (needDoc() && !w.doc) { toast(H('Choose the doctor first.', 'Pehle doctor chuniye.'), true); return; } const p = w.pid ? patient(w.pid) : null;
    if (kind === 'proc') { w.kind = kind; draw(); return; }
    const free = kind === 'follow' && w.pid ? freeTill(w.pid, w.doc || curDocId()) : null; const ef = emerFee();
    // emergency: chosen, or automatic after hours / Sunday (not for a free revisit); reception can switch it off on the next step
    const emer = kind === 'emergency' || (!free && !!emerNow() && !!ef); w.autoEmer = emer && kind !== 'emergency';
    w.kind = kind === 'emergency' ? 'new' : kind; w.vtype = emer ? 'emergency' : kind === 'new' ? 'new' : free ? 'revisit' : 'renew';
    w.items = [...(needReg(p) ? [regItem()] : []), emer ? ef : feeFor(w.kind)];
    if (free && !needReg(p)) { w.free = true; w.items = [feeFor('follow')]; return A.wSubmit(); } if (free) w.items = [regItem()];
    w.free = false; A.wGo('pay'); },
  wEmerOff() { const w = W(); const p = w.pid ? patient(w.pid) : null; w.autoEmer = false; w.vtype = w.kind === 'new' ? 'new' : 'renew'; w.items = [...(needReg(p) ? [regItem()] : []), feeFor(w.kind)]; draw(); },
  wProc(id) { const t = (L().treatments || []).find(x => x.id === id); const w = W(); const p = w.pid ? patient(w.pid) : null; w.vtype = 'proc'; w.items = [...(needReg(p) ? [regItem()] : []), { n: t.n, p: t.p, g: t.gst || 0 }]; w.free = false; A.wGo('pay'); },
  wConfirm() { const w = W(); const total = (w.items || []).reduce((a, x) => a + x.p, 0); let body;
    try { body = total ? moneyBody('reg', total) : { mode: 'later' }; } catch (e) { toast(e.message, true); return; }
    const p = w.pid ? patient(w.pid) : null; const c = mbCalc('reg', total); const dd = (L().doctors || []).find(d => d.id === (w.doc || curDocId())) || doctor();
    A.mconfirm({ name: p ? p.name : capName(S.f.nname) || '', sub: [p && p.uhid ? 'UHID ' + p.uhid : H('New UHID will be made', 'Naya UHID banega'), vtName(w.vtype), dd.short || dd.name, H('OPD no. comes on saving', 'OPD no. save hote hi')].filter(Boolean).join(' · '),
      items: w.items, disc: c.disc, discWhy: (c.m || {}).why, payable: c.payable, round: c.round, paid: c.paid, due: c.due, mode: body.mode === 'later' ? H('pay later', 'baad mein') : body.mode === 'split' ? (body.pays || []).map(x => x.mode.toUpperCase() + ' ' + rs(x.amount)).join(' + ') : String(body.mode || '').toUpperCase() }, () => A.wSubmit()); },
  wPay(k) { W().pay = k; draw(); },
  wTitle(t) { S.f.title = S.f.title === t ? '' : t; if (TITLE_SEX[t] && S.f.title) S.f.sex = TITLE_SEX[t]; draw(); },
  wDoc(id) { W().doc = id; draw(); },
  wDocGo(id) { const w = W(); w.doc = id; w.step = w.pid ? 'why' : 'phone'; draw(); },
  /** Token for a patient already open (patient page): which doctor first when there are several, then the visit. */
  wTokenFor(id) { A.wReset(); const p = patient(id); Object.assign(W(), { pid: id, ph: (p && p.phone) || '', kind: '' }); W().step = 'why'; go('newp'); },
  /** Typing the pin: at 6 digits the areas are fetched once and shown under the box. No redraw, so nothing jumps. */
  pinType(el) { const v = el.value.replace(/\D/g, '').slice(0, 6); if (el.value !== v) el.value = v; S.f.npin = v;
    if (v.length === 6) { if ((S.pinRes || {}).pin === v) A.pinShow(); else A.pinLook(); } else A.pinHide(); },
  async pinLook() { const pin = S.f.npin; const pop = document.getElementById('pinpop'); if (pop) { pop.innerHTML = `<div class="pphint">${H('Finding areas…', 'Area dhoondh raha hoon…')}</div>`; pop.classList.add('on'); }
    try { const r = await api.post({ sid: api.sid, action: 'pin', pin }); S.pinRes = r.ok ? { pin, offices: r.offices } : { pin, err: r.error }; }
    catch { S.pinRes = { pin, err: H('No internet — type the area by hand.', 'Internet nahi — area haath se likho.') }; }
    if (S.f.npin === pin) A.pinShow(); },
  pinShow() { const pop = document.getElementById('pinpop'); const R = S.pinRes; if (!pop || !R) return; S.pinSel = 0;
    pop.innerHTML = R.err ? `<div class="pphint">${esc(R.err)}</div>` : R.offices.map((o, i) => `<button type="button" class="${i === 0 ? 'on' : ''}" onmousedown="event.preventDefault();A.pinChoose(${i})"><b>${esc(o.n)}</b><span>${esc([o.b && o.b !== 'NA' && o.b !== o.n ? o.b : '', o.d, o.s].filter(Boolean).join(', '))}</span></button>`).join('');
    pop.classList.add('on'); },
  pinHide() { const pop = document.getElementById('pinpop'); if (pop) pop.classList.remove('on'); },
  pcKey(e) { const pop = document.getElementById('pinpop'); const bs = pop ? [...pop.querySelectorAll('button')] : []; if (!pop || !pop.classList.contains('on') || !bs.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); S.pinSel = (S.pinSel + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length; bs.forEach((b, i) => b.classList.toggle('on', i === S.pinSel)); bs[S.pinSel].scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { e.preventDefault(); A.pinChoose(S.pinSel || 0); } else if (e.key === 'Escape') A.pinHide(); },
  /** Pick an area: fill area/city and district, state in place, then jump to the house box. */
  pinChoose(i) { const o = ((S.pinRes || {}).offices || [])[i]; if (!o) return; const city = o.b && o.b !== 'NA' && o.b !== o.n ? o.b : '';
    Object.assign(S.f, { npo: city ? `${o.n}, ${city}` : o.n, ncity: city, ndist: o.d, nstate: o.s });
    const set = (id, v) => { const x = document.getElementById(id); if (x) x.value = v; }; set('f_npo', S.f.npo); set('f_nds', `${o.d}, ${o.s}`);
    A.pinHide(); const h = document.getElementById('f_naddr'); h && h.focus({ preventScroll: true }); },
  dsType(v) { const [d, ...st] = String(v).split(','); S.f.ndist = (d || '').trim(); S.f.nstate = st.join(',').trim(); },
  async wSubmit() {
    const w = W(); const btn = $('#wsubmit'); if (w.busy) return;
    try {
      const f = { kind: w.kind || 'new', vitals: {} };
      if (w.pid) { const p = patient(w.pid); Object.assign(f, { pid: p.id, phone: p.phone, name: p.name }); }
      else Object.assign(f, { phone: w.ph, name: capName(S.f.nname), age: S.f.nage, sex: S.f.sex, src: S.f.src, member: !!(w.ph && familyOf(w.ph).length), rel: S.f.rel || '',
        addr: fullAddr(), refby: capName(S.f.refby), ...(S.f.ageMode === 'dob' && S.f.ndob ? { dob: S.f.ndob, age: '' } : {}), oldId: (S.f.noldid || '').trim(), abha: (S.f.nabha || '').trim(), extra: { title: S.f.title || '', ...(S.f.nabhaaddr ? { abhaAddr: S.f.nabhaaddr.trim() } : {}), ...(S.f.npass ? { passport: S.f.npass } : {}), ...(w.intl ? { intl: w.intl } : {}), ...(/^\d{6}$/.test(S.f.npin || '') ? { pin: S.f.npin } : {}), state: S.f.nstate || '', district: S.f.ndist || '', city: S.f.ncity || '', po: S.f.npo || '', ageU: S.f.ageU && S.f.ageU !== 'Y' ? S.f.ageU : '', co: S.f.gname ? `${S.f.gRel || 'C/O'} ${capName(S.f.gname)}` : '', ph2: digits(S.f.nph2 || '').slice(-10), ...(S.f.pcat && S.f.pcat !== 'General' ? { cat: S.f.pcat } : {}) } });
      if (w.doc) f.doc = w.doc; if (w.vtype) f.vtype = w.vtype; if ((w.items || []).some(i => i.reg)) f.reg = true;
      const total = (w.items || []).reduce((a, x) => a + x.p, 0);
      if (w.free) Object.assign(f, { mode: 'free', items: w.items });
      else if (!total) f.mode = 'later';
      else Object.assign(f, moneyBody('reg', total), { items: w.items });
      w.busy = true; btn && btn.classList.add('busy');
      if (w.intl) f.phone = '';
      const r = await api.act('v8_register', f);
      if (w.photo && r.pid) api.act('v8_pmedia', { pid: r.pid, kind: 'photo', data: w.photo }).catch(e => toast(e.message, true)); // approved P1-7
      const v = todayVisits().find(x => x.k === r.key) || {};
      w.given = { opd: r.opd, rc: ((L().bills || []).find(b => b.k === r.key) || { pays: [] }).pays.map(x => x.rc).filter(Boolean), tok: r.added, key: r.key, name: f.name, ahead: r.ahead || 0, sent: r.sent, bill: v.bill }; mbReset('reg'); S.pinRes = null; for (const k of ['pcat', 'npin', 'title', 'nname', 'nage', 'naddr', 'gname', 'refby', 'nph2', 'sex', 'rel', 'ndob', 'ageMode', 'noldid', 'nabha', 'nabhaaddr', 'npass', 'idOpen']) delete S.f[k]; w.step = 'done'; w.busy = false; draw();
    } catch (e) { w.busy = false; btn && btn.classList.remove('busy'); toast(e.message, true); }
  },
});

/* ================= Easy inner screens (calm look) =================
   Same server actions as the classic screens; only the way in is simpler: big rows, one job, Hinglish words. */
const KINDH = k => ({ new: H('New problem', 'Nayi problem'), follow: H('Follow-up', 'Dobara dikhane'), proc: H('Procedure', 'Treatment') }[k] || '');
const payTag = v => { const s = payState(v).s; return s === 'later' || s === 'none' ? `<span class="tag warn">${H('Not paid', 'Paisa baaki')}</span>` : s === 'free' ? `<span class="tag">${H('Free', 'Free')}</span>` : ''; };

/* feedback 21 Nov: in the queue show UHID, phone, bill no, receipt time and money */
const lineMeta = (v, p) => { const ps = payState(v); const b = ps.bill;
  return [p.uhid ? 'UHID ' + esc(p.uhid) : '', p.phone ? '☎ ' + fmtPhone(p.phone) : '', H('Came ', 'Aaye ') + hm(v.time || 0),
    b ? `${H('Bill', 'Bill')} ${esc(b.no)} · ${H('paid', 'diya')} <b>${rs(b.total - (b.due || 0))}</b>${b.due ? ` · <b style="color:var(--warn)">${H('due', 'baaki')} ${rs(b.due)}</b>` : ''} · ${esc(b.mode || '')}` : ''].filter(Boolean).join(' · '); };
/* The whole queue: one row per patient, the main button for what usually comes next, the rest behind "More". */
SCREENS.line = () => { const qd_ = () => (qDocId() && docsHere().find(x => x.id === qDocId())) || doctor();
  const cab = qDocId() ? qCabins().find(c => c.doc === qDocId()) || null : inCabin(); const w = waiting(); const dn = done(); const recCalls = L().callBy === 'reception'; const tab = S.lineTab || 'wait';
  const row = v => { const p = patient(v.pid) || {}; const up = ['later', 'none'].includes(payState(v).s); const open = S.lineOpen === v.k; const noVit = !v.vitals || !Object.keys(v.vitals).length;
    return `<div class="row" style="padding:16px 22px;flex-wrap:wrap"><span class="tk" style="font-size:22px">${esc(v.tok)}</span>
      <div class="g" style="min-width:220px"><span class="nm" style="font-size:19px">${esc(p.name || '')}</span><span class="sm">${esc([p.age ? p.age + ' ' + (SEX[p.sex] || '') : '', KINDH(v.kind), v.prob].filter(Boolean).join(' · '))}</span>
        <span class="sm" style="color:var(--ink2)">${qAllDocs() ? esc(dn_(v)) + ' · ' : ''}${lineMeta(v, p)}</span></div>
      <span class="hint" style="width:110px">${v.status === 'booked' ? H('Booked · not here yet', 'Booking · aaye nahi') : H(waitMin(v) + ' min waiting', waitMin(v) + ' min se')}</span>
      ${payTag(v)}<span class="sp" style="flex:1"></span>
      ${up && can('billing') ? `<button class="btn2" onclick="A.go('paylo',{payK:'${v.k}'})">₹ ${H('Take payment', 'Paisa lo')}</button>` : ''}
      ${noVit ? `<button class="btn2" onclick="A.go('vit',{vitK:'${v.k}'})">♥ ${H('Vitals', 'Vitals')}</button>` : ''}
      ${v.status === 'booked' ? `<button class="btn" style="height:46px" onclick="A.run('v8_arrived',{key:'${v.k}'},'${H('Marked as arrived.', 'Aa gaye — line mein jod diya.')}')">${H('Arrived', 'Aa gaye')}</button>`
        : !(qAllDocs() ? qCabins().some(c => c.doc === v.doc) : cab) || recCalls ? `<button class="btn" style="height:46px" onclick="A.sendIn('${v.k}')">${H('Send in', 'Andar bhejo')}</button>` : ''}
      <button class="btn2" onclick="A.set('lineOpen','${open ? '' : v.k}')">${open ? '✕' : '⋯'}</button>
      ${open ? `<div style="flex-basis:100%;display:flex;gap:10px;flex-wrap:wrap;padding:12px 0 0 56px">
        <button class="btn2" onclick="A.run('v8_moveend',{key:'${v.k}'},'${H('Moved to the end.', 'Line ke end mein bhej diya.')}')">${H('Move to the end', 'Line ke end mein')}</button>
        <button class="btn2" onclick="A.left('${v.k}')">${H('Left without seeing', 'Bina dikhaye chale gaye')}</button>
        <button class="btn2" onclick="A.openFile('${v.pid}')">${H('Open file', 'Patient ki file')}</button>
        <button class="btn2" onclick="A.printOpd('${v.k}')">🖨 ${H('OPD ticket', 'OPD ticket')}</button>
        ${!up && payState(v).bill ? `<button class="btn2" onclick="A.modal('bill','${payState(v).bill.no || payState(v).bill.k || ''}')">${H('See bill', 'Bill dekho')}</button>` : ''}</div>` : ''}</div>`; };
  const cabCard1 = `<div class="card now" style="margin-bottom:18px"><div class="ic">${cab ? '●' : '○'}</div><div style="flex:1"><div class="k">${H('In the cabin', 'Cabin mein')} · ${esc(qd_().short || qd_().name)}</div><div class="v">${cab ? `${esc(cab.tok)} ${esc(nm(cab))} · ${waitMin(cab)} min` : H('Nobody — the cabin is free', 'Koi nahi — cabin khaali hai')}</div></div>
    <button class="btn" onclick="A.wReset();A.go('newp')">＋ ${H('New patient', 'Naya patient')}</button></div>`;
  const cabCard = qAllDocs() ? `<div style="display:grid;grid-template-columns:repeat(${Math.min(docsHere().length, 3)},minmax(0,1fr));gap:12px;margin-bottom:18px">${docsHere().map(dd => { const c = qCabins().find(x => x.doc === dd.id);
    return `<div class="card now" style="margin:0"><div class="ic">${c ? '●' : '○'}</div><div style="flex:1"><div class="k">${esc(dd.short || dd.name)}</div><div class="v">${c ? `${esc(c.tok)} ${esc(nm(c))}` : (dd.status === 'in' ? H('Cabin empty', 'Cabin khaali') : H('Out', 'Bahar'))}</div></div></div>`; }).join('')}</div>` : cabCard1;
  const tabs = `<div class="seg" style="margin-bottom:14px"><button class="${tab === 'wait' ? 'on' : ''}" onclick="A.set('lineTab','wait')">${H('Waiting', 'Line mein')} ${w.length}</button><button class="${tab === 'done' ? 'on' : ''}" onclick="A.set('lineTab','done')">${H('Done', 'Dekh liye')} ${dn.length}</button></div>`;
  const list = tab === 'wait' ? w : dn.slice().reverse();
  return [H('Queue', 'Poori line'), recCalls ? H('Reception sends the next patient in.', 'Agla patient reception andar bhejta hai.') : H('Usually the doctor calls from the cabin. "Send in" only when the cabin is free.', 'Aam taur par doctor cabin se bulate hain. Cabin khaali ho tabhi "Andar bhejo".'),
    qChips() + cabCard + (A.heldBlock ? A.heldBlock(false) : '') + tabs + (list.length ? `<div class="card">${tab === 'wait' ? list.map(row).join('') : list.map(v => `<div class="row" style="padding:14px 22px"><span class="tk">${esc(v.tok)}</span><div class="g"><span class="nm">${esc(nm(v))}</span><span class="sm">${KINDH(v.kind)}</span></div>${payTag(v)}<button class="btn2" onclick="A.openFile('${v.pid}')">${H('Open file', 'File')}</button></div>`).join('')}</div>`
      : `<div class="card pad" style="text-align:center;padding:40px"><span class="hint">${tab === 'wait' ? H('No one is waiting.', 'Line khaali hai.') : H('No one seen yet today.', 'Aaj abhi tak koi nahi dekha.')}</span></div>`)];
};

/* Take payment for one visit: amount, how, done. */
SCREENS.paylo = () => {
  const v = todayVisits().find(x => x.k === S.payK) || (L().visits || []).find(x => x.k === S.payK);
  if (!v) { S.payK = null; return SCREENS.payq ? SCREENS.payq() : [H('Take payment', 'Paisa lo'), '', `<div class="note">${H('Pick a person from the list.', 'List se ek naam chuniye.')}</div>`]; } // approved C8: show who still owes, not a stale message
  if (payState(v).s === 'paid') return [H('Take payment', 'Paisa lo'), '', `<div class="card pad" style="text-align:center;padding:40px"><span class="stamp">${H('Paid', 'Paisa mil gaya')}</span><div style="margin-top:18px;display:flex;gap:12px;justify-content:center"><button class="btn2" onclick="A.go('payq')">${H('Others who have not paid', 'Baaki jinka paisa baaki hai')}</button><button class="btn" onclick="A.go('home')">${H('Home', 'Home')}</button></div></div>`];
  if (!S.payItems || S.payItemsK !== v.k) { S.payItems = [...(v.regFee ? [{ n: 'Registration', p: v.regFee, g: 0 }] : []), v.vt === 'emergency' && emerFee() ? emerFee() : feeFor(v.kind === 'follow' ? 'follow' : 'new'), ...(v.draft || []).map(x => ({ n: x.n, p: x.p, q: 1, r: x.p, d: 0, g: x.g || 0, why: x.why, dr: 1 }))]; S.payItemsK = v.k; mbReset('pay'); } // 0.9.29: + what the doctor charged in the cabin
  const sub = S.payItems.reduce((a, x) => a + x.p, 0); const p = patient(v.pid) || {}; const mo = { pid: v.pid, adv: p.adv || 0 }; const c = mbCalc('pay', sub, mo);
  A.primary = () => A.payloAsk();
  return [H('Take payment', 'Paisa lo'), `${esc(v.tok)} · ${esc(nm(v))}${p.uhid ? ' · UHID ' + esc(p.uhid) : ''} · ${KINDH(v.kind)}`, `
    ${billLines('pay')}
    ${moneyBox('pay', { sub, ...mo })}
    <div style="display:flex;justify-content:flex-end;margin-top:20px"><button class="btn" id="paysave" onclick="A.payloAsk()">${c.due ? H(`${rs(c.paid)} received · ${rs(c.due)} due`, `${rs(c.paid)} mila · ${rs(c.due)} baaki`) : H(`${rs(c.paid)} received`, `${rs(c.paid)} mila`)} ✓</button></div>`];
};
A.payloAsk = () => { const v = (L().visits || []).find(x => x.k === S.payK); if (!v) return; const sub = S.payItems.reduce((a, x) => a + x.p, 0); let body; const p = patient(v.pid) || {}; const mo = { pid: v.pid, adv: p.adv || 0 };
  const bad = S.payItems.find(x => x.list != null && x.r !== x.list && !String(x.why || '').trim()); if (bad) { toast(H(`${bad.n}: write why the price changed.`, `${bad.n}: price kyun badla, likho.`), true); return; }
  try { body = moneyBody('pay', sub, mo); } catch (e) { toast(e.message, true); return; } const c = mbCalc('pay', sub, mo);
  A.mconfirm({ name: p.name || '', sub: [p.uhid ? 'UHID ' + p.uhid : '', v.opd || v.tok, vtName(v.vt)].filter(Boolean).join(' · '), items: S.payItems, disc: c.disc, discWhy: (c.m || {}).why, payable: c.payable, round: c.round, paid: c.paid, due: c.due,
    mode: body.mode === 'split' ? (body.pays || []).map(x => x.mode.toUpperCase() + ' ' + rs(x.amount)).join(' + ') : String(body.mode || '').toUpperCase() }, () => A.payloSave()); };
A.payloSave = async () => {
  const v = (L().visits || []).find(x => x.k === S.payK); if (!v || S.payBusy) return; const sub = S.payItems.reduce((a, x) => a + x.p, 0);
  const p = patient(v.pid) || {};
  try { const body = moneyBody('pay', sub, { pid: v.pid, adv: p.adv || 0 }); S.payBusy = true; const r = await api.act('v8_pay', { day: v.date, k: v.k, items: S.payItems.map(lineOut), ...body });
    toast(H(`Bill ${r.billed} saved.`, `Bill ${r.billed} ban gaya.`)); S.payItems = null; S.payBusy = false; mbReset('pay'); const next = unpaid()[0]; next ? go('paylo', { payK: next.k }) : go('payq'); }
  catch (e) { S.payBusy = false; toast(e.message, true); }
};

/* 0.9.24 — bill lines on Take payment: add from the price list or stock, quantity, line discount; a price that differs from the list needs a reason (the server checks it too). */
const listPrice = it => { const st = (L().stock || []).find(x => x.id === it.i) || (L().stock || []).find(x => x.name.toLowerCase() === String(it.n).toLowerCase());
  if (st) return st.price; const t = (L().treatments || []).find(x => x.n.toLowerCase() === String(it.n).toLowerCase()); return t ? t.p : null; };
const lineOut = x => ({ n: x.n, g: x.g || 0, q: x.q || 1, r: x.r ?? x.p, d: x.d || 0, p: x.p, ...(x.i ? { i: x.i } : {}), ...(x.why ? { why: x.why } : {}) });
const m2 = v => Math.max(0, Math.round((Number(String(v ?? '').replace(/[^\d.]/g, '')) || 0) * 100) / 100); // 0.9.28: rates with paise
const relineAmt = x => { x.q = Math.max(1, Math.round(Number(x.q) || 1)); x.r = m2(x.r); x.d = Math.min(Math.round(x.q * x.r * 100) / 100, m2(x.d)); x.p = Math.round((x.q * x.r - x.d) * 100) / 100; return x; };
export function billLines(key) { const its = S.payItems || []; its.forEach(x => { if (x.r == null) { x.r = x.p; x.q = x.q || 1; x.d = x.d || 0; } if (x.list === undefined) x.list = listPrice(x); });
  const q = String(S.f.bladd || '').toLowerCase().trim();
  const hits = q.length > 1 ? [...(L().treatments || []).filter(t => t.n.toLowerCase().includes(q)).map(t => ({ n: t.n, p: t.p, g: t.gst || 0, k: t.cat === 'consult' ? H('fee', 'fees') : H('procedure', 'procedure') })),
    ...(L().stock || []).filter(i => i.name.toLowerCase().includes(q) && i.kind !== 'consumable').map(i => ({ n: i.name, p: i.price, g: i.gst || 0, i: i.id, k: `${i.kind === 'medicine' ? H('medicine', 'dawai') : H('product', 'product')} · ${i.qty} ${H('in stock', 'stock mein')}` }))].filter((x, j, a) => a.findIndex(y => y.n.toLowerCase() === x.n.toLowerCase()) === j).slice(0, 6) : [];
  return `<div class="card" style="margin-bottom:14px"><table class="t"><thead><tr><th>${H('Item', 'Item')}</th><th class="num" style="width:80px">${H('Qty', 'Ginti')}</th><th class="num" style="width:120px">${H('Price', 'Rate')}</th><th class="num" style="width:110px">${H('Discount ₹', 'Discount ₹')}</th><th class="num" style="width:110px">${H('Amount', 'Rakam')}</th><th style="width:36px"></th></tr></thead><tbody>
    ${its.map((x, j) => { const chg = x.list != null && x.r !== x.list;
      return `<tr><td><b>${esc(x.n)}</b>${x.list != null && !chg ? ` <span class="sm" title="${H('Price from the list', 'List ka rate')}">🔒</span>` : ''}${chg ? `<div style="margin-top:6px"><input class="in" style="height:32px;font-size:13px;width:100%;border-color:#E8B04A" placeholder="${H(`Why ₹${x.r} instead of ₹${x.list}? *`, `₹${x.list} ki jagah ₹${x.r} kyun? *`)}" value="${esc(x.why || '')}" oninput="S.payItems[${j}].why=this.value"></div>` : ''}</td>
        <td class="num"><input class="in mono" style="height:34px;width:64px;text-align:right" inputmode="numeric" value="${x.q}" aria-label="${H('Quantity', 'Ginti')}" onchange="A.blSet(${j},'q',this.value)"></td>
        <td class="num"><input class="in mono" style="height:34px;width:96px;text-align:right" inputmode="decimal" value="${x.r}" aria-label="${H('Price', 'Rate')}" onchange="A.blSet(${j},'r',this.value)"></td>
        <td class="num"><input class="in mono" style="height:34px;width:96px;text-align:right" value="${x.d || ''}" placeholder="₹ or %" aria-label="${H('Line discount', 'Discount')}" onchange="A.blSet(${j},'d',this.value)"></td>
        <td class="num mono"><b>${rs(x.p)}</b></td><td><button class="btn3" aria-label="${H('Remove', 'Hatao')}" onclick="A.blDel(${j})">✕</button></td></tr>`; }).join('')}</tbody></table>
    <div class="pad" style="position:relative"><input class="in" id="f_bladd" style="height:42px;width:100%" placeholder="${H('Add a procedure, product or medicine — type its name', 'Procedure, product ya dawai jodo — naam likho')}" value="${esc(S.f.bladd || '')}" oninput="A.field('bladd',this.value);A.blLive()">
      <div id="blhits">${hits.length ? `<div class="card" style="margin-top:6px;overflow:hidden">${hits.map((h, j) => `<button class="row" style="width:100%;border:0;background:none;display:flex;justify-content:space-between;padding:10px 14px;cursor:pointer" onclick='A.blAdd(${JSON.stringify(h).replace(/'/g, "&#39;")})'><span><b>${esc(h.n)}</b> <span class="sm">· ${esc(h.k)}</span></span><span class="mono">${rs(h.p)}</span></button>`).join('')}</div>` : ''}</div></div></div>`; }
Object.assign(A, {
  blSet(j, k, v) { const x = S.payItems[j]; if (!x) return; if (k === 'd' && /%\s*$/.test(String(v))) x.d = Math.round(x.q * x.r * Math.min(100, Number(String(v).replace(/[^\d.]/g, '')) || 0)) / 100; else x[k] = v; relineAmt(x); mbReset('pay'); draw(); },
  blDel(j) { S.payItems.splice(j, 1); mbReset('pay'); draw(); },
  blAdd(h) { const ex = S.payItems.find(x => x.n.toLowerCase() === h.n.toLowerCase()); if (ex) { ex.q = (ex.q || 1) + 1; relineAmt(ex); } else S.payItems.push(relineAmt({ n: h.n, q: 1, r: h.p, d: 0, g: h.g || 0, ...(h.i ? { i: h.i } : {}), list: h.p })); S.f.bladd = ''; mbReset('pay'); draw(); setTimeout(() => { const i = document.getElementById('f_bladd'); if (i) i.focus(); }); },
  blLive() { clearTimeout(A._blT); A._blT = setTimeout(() => draw(), 120); },
});

const VK = ['wt', 'ht', 'bp', 'pulse', 'rr', 'temp', 'spo2', 'sugar'];
/* feedback 21 Nov: BMI by itself (and pulse pressure, MAP from the BP), like their system */
export function vCalc(f = S.f, p = 'v_') { const wt = parseFloat(f[p + 'wt']), ht = parseFloat(f[p + 'ht']); const bp = String(f[p + 'bp'] || '').match(/(\d{2,3})\s*\/\s*(\d{2,3})/);
  const bmi = wt > 0 && ht > 50 ? (wt / ((ht / 100) ** 2)).toFixed(1) : ''; const s = bp ? +bp[1] : 0, d = bp ? +bp[2] : 0;
  return { bmi, bmiT: !bmi ? '' : bmi < 18.5 ? H('underweight', 'kam wazan') : bmi < 25 ? H('normal', 'normal') : bmi < 30 ? H('overweight', 'zyada wazan') : H('obese', 'motapa'), pp: bp ? String(s - d) : '', map: bp ? String(Math.round(d + (s - d) / 3)) : '' }; }
A.vLive = () => { const C = vCalc(); const el = document.querySelectorAll('.vcalc b'); const sm = document.querySelectorAll('.vcalc small'); if (el.length === 3) [[C.bmi, C.bmiT], [C.pp, 'mmHg'], [C.map, 'mmHg']].forEach(([v, u], i) => { el[i].textContent = v || '—'; sm[i].textContent = v ? u : H('works out by itself', 'apne aap niklega'); }); };
/* Vitals: pick a patient, six big boxes, save, the next one opens by itself. */
SCREENS.vit = () => {
  const w = waiting().filter(v => v.status === 'waiting'); const need = w.filter(v => !v.vitals || !Object.keys(v.vitals).length);
  const v = todayVisits().find(x => x.k === S.vitK) || need[0];
  if (!v) return [H('Vitals', 'Vitals'), '', (w.length ? `<div class="card pad" style="text-align:center;padding:40px"><span class="stamp">${H('All done', 'Sab ho gaye')}</span><div class="hint" style="margin-top:10px">${H('Everyone waiting has vitals.', 'Line mein sabke vitals ho gaye.')}</div></div>` : `<div class="card pad" style="text-align:center;padding:40px"><div class="hint">${H('Nobody is waiting, so no vitals to take.', 'Line mein koi nahi, isliye vitals lene ko koi nahi.')}</div></div>`)];
  if (S.vitFor !== v.k) { S.vitFor = v.k; const vt = v.vitals || {}; for (const k of VK) S.f['v_' + k] = vt[k] || ''; }
  const p = patient(v.pid) || {}; A.primary = () => A.vitSave();
  const F = [['wt', H('Weight', 'Wazan'), 'kg'], ['ht', H('Height', 'Lambai'), 'cm'], ['bp', 'BP', '120/80'], ['pulse', H('Pulse', 'Pulse'), '/min'], ['temp', H('Temperature', 'Bukhaar'), '°F'], ['spo2', 'SpO₂', '%'], ['rr', H('Breathing', 'Saans'), '/min'], ['sugar', H('Sugar', 'Sugar'), 'mg/dL']]; const C = vCalc();
  setTimeout(() => { const i = $('#f_v_wt'); if (i && !i.value && document.activeElement?.tagName !== 'INPUT') i.focus(); });
  return [H('Vitals', 'Vitals'), `${need.length} ${H('waiting without vitals', 'logon ke vitals baaki')}`, `
    <div style="display:grid;grid-template-columns:280px 1fr;gap:22px;align-items:start">
      <div class="card">${(need.length ? need : [v]).map(x => `<div class="row ${x.k === v.k ? 'sel' : ''}" style="padding:14px 18px;cursor:pointer" onclick="A.go('vit',{vitK:'${x.k}'})"><span class="tk">${esc(x.tok)}</span><div class="g"><span class="nm">${esc(nm(x))}</span><span class="sm">${qAllDocs() ? esc(dn_(x)) + ' · ' : ''}${waitMin(x)} min</span></div></div>`).join('')}</div>
      <div class="card" style="padding:24px"><div style="font-size:24px;font-weight:600">${esc(v.tok)} · ${esc(p.name || '')}</div><div class="hint" style="margin-bottom:18px">${esc([p.age ? p.age + ' ' + (SEX[p.sex] || '') : '', v.prob].filter(Boolean).join(' · '))}${p.allergies ? ` · <b style="color:var(--bad)">${H('Allergy', 'Allergy')}: ${esc(p.allergies)}</b>` : ''}</div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:16px">${F.map(([k, l, u]) => `<label class="fld"><span class="hint">${l}</span><div style="display:flex;align-items:center;gap:8px"><input class="in" id="f_v_${k}" style="height:58px;font-size:22px" value="${esc(S.f['v_' + k] || '')}" placeholder="—" oninput="A.field('v_${k}',this.value);A.vLive()" onkeydown="if(event.key==='Enter')A.vitSave()"><span class="hint">${u}</span></div></label>`).join('')}</div>
        <div class="vcalc">${[['BMI', C.bmi, C.bmiT], [H('Pulse pressure', 'Pulse pressure'), C.pp, 'mmHg'], ['MAP', C.map, 'mmHg']].map(([l, v, u]) => `<div><span>${l}</span><b>${v || '—'}</b><small>${v ? esc(u) : H('works out by itself', 'apne aap niklega')}</small></div>`).join('')}</div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:22px"><span class="hint">${H('The doctor sees these and does not type them again. Enter = save.', 'Doctor ko ye dikh jaayenge, dobara likhna nahi padega. Enter = save.')}</span><button class="btn" onclick="A.vitSave()">${H('Save · next patient', 'Save karo · agla patient')} →</button></div></div></div>`];
};
A.vitSave = async () => {
  const k = S.vitFor; const C = vCalc(); const vit = Object.fromEntries(['wt', 'ht', 'bp', 'pulse', 'rr', 'temp', 'spo2', 'sugar'].map(x => [x, String(S.f['v_' + x] || '').trim()]).concat([['bmi', C.bmi], ['pp', C.pp], ['map', C.map]]).filter(([, y]) => y));
  if (!Object.keys(vit).length) { toast(H('Fill at least one box.', 'Kam se kam ek box bharo.'), true); return; }
  try { await api.act('v8_vitals', { key: k, vitals: vit }); toast(H('Vitals saved.', 'Vitals save ho gaye.')); S.vitK = ''; S.vitFor = ''; draw(); } catch (e) { toast(e.message, true); }
};

/* Calls: who to call back, one row each, the result in one tap. */
SCREENS.callsE = () => {
  const cs = L().calls || []; const open = cs.filter(c => !c.done); const dn = cs.filter(c => c.done); const inbox = (L().inbox || []).slice().reverse(); const tab = S.cTab || 'open';
  const list = tab === 'open' ? open : dn;
  return [H('Calls & WhatsApp', 'Phone / WhatsApp'), H('The WhatsApp bot answers most people. These need a person.', 'Zyada log ko WhatsApp bot jawab de deta hai. Inhe insaan chahiye.'), `
    <div class="seg" style="margin-bottom:14px"><button class="${tab === 'open' ? 'on' : ''}" onclick="A.set('cTab','open')">${H('To call', 'Call karna hai')} ${open.length}</button><button class="${tab === 'wa' ? 'on' : ''}" onclick="A.set('cTab','wa')">${H('WhatsApp today', 'Aaj ke WhatsApp')} ${inbox.length}</button><button class="${tab === 'done' ? 'on' : ''}" onclick="A.set('cTab','done')">${H('Done', 'Ho gaye')} ${dn.length}</button></div>
    ${tab === 'wa' ? `<div class="card">${inbox.length ? inbox.map(e => { const p = patient(e.pid) || {}; return `<div class="row" style="padding:16px 22px"><div class="g"><span class="nm" style="font-size:19px">${esc(p.name || H('Unknown', 'Anjaan'))}</span><span>${esc(e.text)}</span><span class="sm">${hm(e.time)}</span></div>${p.phone ? `<a class="btn2" href="https://wa.me/91${p.phone}" target="_blank">${H('Open WhatsApp', 'WhatsApp kholo')}</a>` : ''}</div>`; }).join('') : `<div class="pad hint">${H('No messages today.', 'Aaj koi message nahi.')}</div>`}</div>`
    : `<div class="card">${list.length ? list.map(c => `<div class="row" style="padding:16px 22px;flex-wrap:wrap"><div class="g" style="min-width:240px"><span class="nm" style="font-size:19px">${esc(c.name)}</span><span>${esc(c.why || (c.kind === 'mc' ? H('Missed call', 'Missed call') : ''))}</span><span class="sm">+91 ${fmtPhone(c.phone)} · ${hm(c.when)}${c.how ? ' · ' + esc(c.how) : ''}</span></div><span class="sp" style="flex:1"></span>
      ${c.done ? `<span class="tag">${esc(c.result || H('Done', 'Ho gaya'))}</span>` : `<a class="btn" style="height:46px;background:var(--ok)" href="tel:+91${c.phone}">☏ Call</a>
        <button class="btn2" onclick="A.run('v8_cb',{id:'${c.id}',phone:'${c.phone}',r:'noans'},'${H('Noted: no answer.', 'Likh liya: phone nahi uthaya.')}')">${H('No answer', 'Nahi uthaya')}</button>
        <button class="btn2" onclick="A.go('appt',{selAppt:'new'});A.field('bphone','${c.phone}');A.field('bname','${esc(c.name)}',true)">${H('Book', 'Appointment do')}</button>
        <button class="btn2" onclick="A.run('v8_cb',{id:'${c.id}',phone:'${c.phone}',r:'done'},'${H('Done.', 'Ho gaya.')}')">✓ ${H('Done', 'Ho gaya')}</button>`}</div>`).join('') : `<div class="pad hint">${tab === 'open' ? H('Nobody is waiting for a call.', 'Kisi ko call nahi karna.') : H('Nothing done yet today.', 'Aaj abhi kuch nahi hua.')}</div>`}</div>`}`];
};

/* Dues clearance (feedback 21 Nov): pick a bill with money still due → see bill, earlier discount, earlier paid, due → collect part or all, with a discount if allowed. */
SCREENS.duesE = () => {
  const ds = (L().dues || []).filter(d => d.kind === 'bill'); const q = String(S.f.dq || '').toLowerCase().trim();
  const pick = S.dueNo && ds.find(d => d.no === S.dueNo);
  if (!pick) { // 0.9.37 (M9): one row per patient with their total; a patient with several bills opens their bills
    const total = ds.reduce((a, d) => a + d.due, 0); const ageD = d => Math.max(0, Math.round((new Date(T() + 'T12:00:00') - new Date(d + 'T12:00:00')) / 864e5));
    const byP = {}; for (const d of ds) (byP[d.pid] ||= []).push(d);
    const groups = Object.entries(byP).map(([pid, bs]) => ({ pid, bs: bs.sort((a, b) => a.date > b.date ? 1 : -1), due: bs.reduce((a, d) => a + d.due, 0) }))
      .filter(g => { const p = patient(g.pid) || {}; return !q || [p.name, p.phone, p.uhid, ...g.bs.map(d => d.no)].join(' ').toLowerCase().includes(q); }).sort((a, b) => b.due - a.due);
    const one = S.duePid && byP[S.duePid] ? byP[S.duePid] : null;
    if (one) { const p = patient(S.duePid) || {}; const tot = one.reduce((a, d) => a + d.due, 0);
      return [H('Clear dues', 'Baaki paisa lo'), `${esc(p.name || '')} · ${one.length} ${H('bills', 'bill')} · ${rs(tot)} ${H('due', 'baaki')}`, `<button class="cback" onclick="A.go('duesE',{duePid:''})">← ${H('All patients', 'Sab patient')}</button>
      <div class="card">${one.map(d => `<div class="row" style="padding:14px 22px"><div class="g"><span class="nm">${H('Bill ', 'Bill ') + esc(d.no)}</span><span class="sm">${esc(dayText(d.date, T()))} · ${ageD(d.date)} ${H('days ago', 'din pehle')}</span></div>
        <div style="text-align:right;margin-right:10px"><div class="hint">${H('Due', 'Baaki')}</div><b style="font-size:20px;color:var(--warn)">${rs(d.due)}</b></div><button class="btn" style="height:46px" onclick="A.go('duesE',{dueNo:'${d.no}'})">${H('Collect', 'Paisa lo')}</button></div>`).join('')}</div>
      <div class="sm" style="margin-top:10px">${H('Oldest bill first. Each bill gets its own receipt.', 'Sabse purana bill pehle. Har bill ki alag receipt.')}</div>`]; }
    return [H('Clear dues', 'Baaki paisa lo'), H(`${rs(total)} still to come from ${Object.keys(byP).length} patient${Object.keys(byP).length === 1 ? '' : 's'} (${ds.length} bill${ds.length === 1 ? '' : 's'})`, `${Object.keys(byP).length} patient se ${rs(total)} aana baaki (${ds.length} bill)`), `
      <input class="in" id="f_dq" style="height:52px;font-size:18px;margin-bottom:14px" placeholder="${H('Search name, mobile, UHID or bill no', 'Naam, mobile, UHID ya bill no se dhundho')}" value="${esc(S.f.dq || '')}" oninput="A.field('dq',this.value,true)">
      <div class="card">${groups.length ? groups.map(g => { const p = patient(g.pid) || {}; const many = g.bs.length > 1; return `<div class="row" style="padding:14px 22px"><div class="g"><span class="nm" style="font-size:19px">${esc(p.name || 'Patient')}</span><span class="sm">${[p.uhid ? 'UHID ' + p.uhid : '', p.phone ? '+91 ' + fmtPhone(p.phone) : '', many ? `${g.bs.length} ${H('bills', 'bill')}` : H('Bill ', 'Bill ') + g.bs[0].no, H('oldest ', 'sabse purana ') + ageD(g.bs[0].date) + (ageD(g.bs[0].date) === 1 ? H(' day', ' din') : H(' days', ' din'))].filter(Boolean).map(esc).join(' · ')}</span></div>
        <div style="text-align:right;margin-right:10px"><div class="hint">${H('Due', 'Baaki')}</div><b style="font-size:20px;color:var(--warn)">${rs(g.due)}</b></div><button class="btn" style="height:46px" onclick="A.go('duesE',${many ? `{duePid:'${g.pid}'}` : `{dueNo:'${g.bs[0].no}'}`})">${many ? H('See bills', 'Bill dekho') : H('Collect', 'Paisa lo')}</button></div>`; }).join('')
        : `<div class="pad hint" style="text-align:center;padding:36px">${ds.length ? H('No patient matches.', 'Koi nahi mila.') : H('No dues — everyone has paid.', 'Koi baaki nahi — sabne de diya.')}</div>`}</div>`]; }
  const p = patient(pick.pid) || {}; const b = (L().bills || []).find(x => x.no === pick.no) || {}; const paidBefore = (b.pays || []).reduce((a, x) => a + x.amt, 0);
  const c = mbCalc('due', pick.due); A.primary = () => A.duesSave();
  return [H('Clear dues', 'Baaki paisa lo'), `${esc(p.name || '')}${p.uhid ? ' · UHID ' + esc(p.uhid) : ''} · ${H('Bill', 'Bill')} ${esc(pick.no)} · ${dayText(pick.date, T())}`, `
    <button class="cback" onclick="A.go('duesE',{dueNo:''})">← ${H('Other bills', 'Dusre bill')}</button>
    <div class="mstrip" style="margin-bottom:14px">${[[H('Total bill', 'Kul bill'), (b.total || 0) + (b.discount || 0)], [H('Earlier discount', 'Pehle ka discount'), b.discount || 0], [H('Paid earlier', 'Pehle diya'), paidBefore], [H('Due now', 'Abhi baaki'), pick.due], [H('Refund', 'Refund'), (b.refund && b.refund.amt) || 0]].map(([l, v], i) => `<div class="${i === 3 ? 'warn' : ''}"><span>${l}</span><b>${rs(v)}</b></div>`).join('')}</div>
    <div class="card" style="padding:12px 22px;margin-bottom:14px">${(b.items || []).map(i => `<div style="display:flex;justify-content:space-between;padding:3px 0"><span>${esc(i.n)}</span><span>${rs(i.amt ?? i.p ?? 0)}</span></div>`).join('')}</div>
    ${moneyBox('due', { sub: pick.due, title: 'Dues ' + pick.no })}
    <div style="display:flex;justify-content:flex-end;gap:12px;margin-top:20px"><button class="btn" id="duesave" onclick="A.duesSave()">${c.due ? H(`${rs(c.paid)} received · ${rs(c.due)} still due`, `${rs(c.paid)} mila · ${rs(c.due)} abhi bhi baaki`) : H('Clear fully', 'Poora clear karo')} ✓</button></div>`];
};
A.duesSave = async () => { const d = (L().dues || []).find(x => x.no === S.dueNo); if (!d || S.dueBusy) return;
  try { const body = moneyBody('due', d.due); S.dueBusy = true; const r = await api.act('v8_due_pay', { no: d.no, disc: body.disc || 0, discWhy: body.discWhy, discBy: body.discBy, pays: body.pays || [] });
    S.dueBusy = false; mbReset('due'); toast(r.left ? H(`Saved. ${rs(r.left)} still due.`, `Save ho gaya. ${rs(r.left)} abhi bhi baaki.`) : H('Dues cleared.', 'Baaki paisa clear ho gaya.')); go('duesE', { dueNo: '' }); }
  catch (e) { S.dueBusy = false; toast(e.message, true); } };

/* F3 — find any patient by name, UHID or mobile (like their "patient queue & directory"): give a token, open the file, reprint the OPD ticket. */
SCREENS.find = () => {
  const q = S.f.fq || ''; const list = q.trim() ? findPeople(q).slice(0, 30) : todayVisits().map(v => patient(v.pid)).filter(Boolean).slice(-20).reverse();
  setTimeout(() => { const i = $('#f_fq'); if (i && document.activeElement !== i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } });
  return [H('Find a patient', 'Patient dhundho'), H('Name, UHID or mobile · F3 from anywhere', 'Naam, UHID ya mobile · kahin se bhi F3'), `
    <input class="in" id="f_fq" style="height:58px;font-size:20px;margin-bottom:14px" placeholder="${H('Type a name, UHID or mobile…', 'Naam, UHID ya mobile likho…')}" value="${esc(q)}" oninput="A.field('fq',this.value,true)">
    ${!q.trim() ? `<div class="hint" style="margin-bottom:8px">${H("Today's patients", 'Aaj ke patient')}</div>` : ''}
    <div class="card">${list.length ? list.map(p => { const tv = todayVisits().find(v => v.pid === p.id); const lv = lastVisit(p.id);
      return `<div class="row" style="padding:14px 22px"><div class="av">${esc(initials(p.name))}</div><div class="g"><span class="nm" style="font-size:19px">${esc([p.x && p.x.title, p.name].filter(Boolean).join(' '))}</span>
        <span class="sm">${esc([p.uhid ? 'UHID ' + p.uhid : '', p.age ? p.age + ' ' + (SEX[p.sex] || '') : '', p.phone ? '+91 ' + fmtPhone(p.phone) : H('no mobile', 'mobile nahi'), p.addr].filter(Boolean).join(' · '))}</span>
        <span class="sm">${tv ? `<b style="color:var(--ok)">${H('Today', 'Aaj')}: ${esc(tv.tok)} · ${payState(tv).s === 'paid' || payState(tv).s === 'part' ? H('paid', 'paisa diya') : H('not paid', 'paisa baaki')}</b>` : lv ? H('Last visit ', 'Pichhli baar ') + dayText(lv.date, T()) : H('Never came', 'Kabhi nahi aaye')}</span></div>
        ${tv ? `<button class="btn2" onclick="A.printOpd('${tv.k}')">🖨 ${H('Reprint', 'Dobara print')}</button>` : can('front') ? `<button class="btn" style="height:46px" onclick="A.findToken('${p.id}')">${H('Give token', 'Token do')}</button>` : ''}
        <button class="btn2" onclick="A.openFile('${p.id}')">${H('File', 'File')}</button></div>`; }).join('')
      : `<div class="pad hint" style="text-align:center;padding:30px">${q.trim() ? H('Nobody found. Check the spelling or try the mobile number.', 'Koi nahi mila. Spelling dekho ya mobile number se dhundho.') : H('No patients today yet.', 'Aaj abhi koi patient nahi.')}</div>`}</div>`];
};
/* waiting-room TV: every doctor with room, who is inside, who is next, and a Hindi voice call (feedback 21 Nov) */
A.tvOpen = async () => { try { const r = await api.act('v8_tvkey', {}); window.open('/' + r.tv, '_blank'); } catch (e) { toast(e.message, true); } };
A.findToken = pid => A.wTokenFor(pid); // 0.9.40: which doctor first when there are several
