/**
 * 0.9.37 Homes (29 Nov 2026, mockups M1–M3, Alok: "build"): each role's Today screen answers that role's first questions.
 * Owner: money in, patients, money to collect, messages left, what needs me, right now in the clinic, last 7 days.
 * Doctor: who is in my cabin, who is next (Call next), back after test, follow-ups due, reports to see.
 * Pharmacist: prescriptions to give, expiring, low stock, today's sales.
 * home.js picks these through window.HOME37; the older door homes stay for the other jobs.
 */
import { S, SCREENS, draw } from '../core.js';
import { api } from '../api.js';
import { L, T, me, money, patient, todayVisits, done, waiting, inCabin, allDoctors, rxOf, visitsOf, cashDays, curDocId, waitMin } from '../data.js';
import { esc, rs, SEX } from '../util.js';
import { H } from '../lang.js';
import { labJobs, labDanger, door, doorsRow, moreLink, nowCard } from './home.js';

const A = window.A;
const ok = id => !window.CD_allowed || window.CD_allowed(id);
const pad = n => String(n).padStart(2, '0');
const addD = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
const days = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
const dName = d => new Date(d + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'short' });
const dLong = d => new Date(d + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' });
const monYr = d => d ? new Date(d.slice(0, 7) + '-15T12:00:00').toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : '';
const monthEnd = d => { const x = new Date(d.slice(0, 7) + '-01T12:00:00'); x.setMonth(x.getMonth() + 1); x.setDate(0); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
const dd = n => `${n} ${n === 1 ? H('day', 'din') : H('days', 'din')}`;
const k0 = n => n >= 1000 ? (Math.round(n / 100) / 10) + 'k' : String(n);
const chip = (t, c) => { const C = { g: ['#E6F4EA', '#1F7A4A'], o: ['#FDF0E6', '#A8561A'], r: ['#FDECEC', '#9B1C1C'], n: ['#F1EEE7', '#6B6356'], y: ['#FBF3DF', '#8A6A1F'] }[c] || ['#F1EEE7', '#6B6356'];
  return `<span class="zst" style="background:${C[0]};color:${C[1]}">${t}</span>`; };
const kpi = (l, v, s, col = '', on = '') => `<div class="zc zp h37k" ${on ? `role="button" tabindex="0" onclick="${on}"` : ''}><div class="sm">${l}</div><div class="h37n">${v}</div><div class="sm" ${col ? `style="color:${col}"` : ''}>${s}</div></div>`;
const card = (t, right, body) => `<div class="zc"><div class="zh"><b style="flex:1">${t}</b>${right || ''}</div>${body}</div>`;
const row = (a, b = '') => `<div class="zrow"><div style="flex:1;min-width:0">${a}</div>${b}</div>`;
const empty = t => `<div class="zrow"><span class="sm">${t}</span></div>`;
const wrap = (title, sub, body) => ['', '', `<div class="cwrap wide h37" style="padding-top:22px"><div class="ctitle" style="margin-bottom:18px"><h1 style="white-space:nowrap">${title}</h1><span class="sub">${sub}</span></div>${body}</div>`];
const pname = pid => (patient(pid) || {}).name || '';
const GREEN = '#1F7A4A', ORANGE = '#A8561A';
const pharmAmt = b => (b.items || []).filter(i => i.i).reduce((a, i) => a + Number(i.amt || 0), 0);
const docName = id => { const d = allDoctors().find(x => x.id === id) || {}; return d.short || d.name || ''; };

/** Message credits (owner): asked once, again after 10 minutes. */
function credits() { if (me().role !== 'owner') return null; const c = S.cr37;
  if ((!c || Date.now() - c.at > 600000) && !S.cr37B) { S.cr37B = 1; api.act('v8_credits', {}).then(r => { S.cr37 = { ...(r.credits || {}), at: Date.now() }; S.cr37B = 0; draw(); }).catch(() => { S.cr37 = { err: 1, at: Date.now() }; S.cr37B = 0; }); }
  return c && !c.err ? c : null; }

/* ======================= M1 owner ======================= */
function ownerHome() { const t = T(); const net = m => m.total - m.refunds;
  const M = money(t, t), W = money(addD(t, -7), addD(t, -7)); const diff = net(M) - net(W);
  const tv = todayVisits(); const seen = tv.filter(v => v.status === 'done').length; const wN = tv.filter(v => ['waiting', 'booked'].includes(v.status) && !v.held).length;
  const booked = (L().appts || []).filter(a => a.date === t && (a.st || 'booked') === 'booked' && !tv.some(v => v.pid === a.pid)).length;
  const dues = (L().dues || []).filter(d => Number(d.due) > 0); const dueAmt = dues.reduce((a, d) => a + Number(d.due), 0);
  const duePeople = new Set(dues.map(d => d.pid)).size; const oldest = dues.reduce((a, d) => d.date && (!a || d.date < a) ? d.date : a, '');
  // 0.9.56: no credits look-up here any more (the card became Bookings today)
  const apToday = (L().appts || []).filter(a => a.date === t && (a.st || 'booked') !== 'cancelled'); const waN = apToday.filter(a => /whatsapp|bot|form/i.test(a.src || '')).length;
  const msgKpi = kpi(H('Bookings today', 'Aaj ki booking'), String(apToday.length), apToday.length ? (waN ? H(`${waN} from WhatsApp`, `${waN} WhatsApp se`) : H('all at reception', 'sab reception se')) : H('none yet', 'abhi koi nahi'), '', "A.go('appt')");
  // what needs the owner — each line says what and has one button
  const need = []; const ap = (L().approvals || []).filter(a => a.status === 'wait');
  ap.slice(0, 3).forEach(a => need.push([`${esc(a.name || H('Approval', 'Approval'))} — ₹${Number(a.amount || 0).toLocaleString('en-IN')} ${H('waiting for your OK', 'aapke OK ka intezaar')}`, H('Review', 'Dekho'), "A.m3Open('approvals')"]));
  const short = cashDays().filter(c => c.diff && !c.checked); if (short.length) need.push([H(`Cash did not match on ${short.length} day${short.length > 1 ? 's' : ''}`, `${short.length} din cash match nahi hua`), H('See', 'Dekho'), "A.go('close')"]);
  const exp30 = []; for (const i of L().stock || []) for (const b of i.batches || []) if (b.qty > 0 && b.expiry && b.expiry <= addD(t, 30)) exp30.push(i.name);
  if (exp30.length) need.push([`${exp30.length} ${H('medicine batch' + (exp30.length > 1 ? 'es expire' : ' expires') + ' within 30 days', 'dawai batch 30 din mein expire')} — ${esc([...new Set(exp30)].slice(0, 2).join(', '))}`, H('See stock', 'Stock dekho'), "A.go('pharmhome37')"]);
  const pw = (L().purchases || []).filter(p => p.status === 'waiting'); if (pw.length) need.push([H(`${pw.length} purchase bill${pw.length > 1 ? 's' : ''} to check`, `${pw.length} kharid bill check karne hain`) + ` — ${esc(pw[0].sname || '')}`, H('Check', 'Check karo'), "A.go('stock',{stView:'pur'})"]);
  const supDue = (L().suppliers || []).filter(s => Number(s.owe) > 0 && s.due && s.due <= addD(t, 7)); if (supDue.length) need.push([H(`Pay ${supDue[0].name} by ${dName(supDue[0].due)} ${supDue[0].due.slice(8)}`, `${supDue[0].name} ko ${supDue[0].due.slice(8)} tak dena hai`) + `${supDue.length > 1 ? ` (+${supDue.length - 1})` : ''}`, H('See', 'Dekho'), "A.go('stock',{stView:'sup'})"]);
  const old = dues.filter(d => d.date && days(d.date, t) > 30); if (old.length) need.push([H(`${old.length} due${old.length > 1 ? 's are' : ' is'} over 30 days old`, `${old.length} baaki paisa 30 din se purana`), H('See dues', 'Dekho'), "A.go('duesE')"]);
  // right now
  const docs = allDoctors().filter(d => d.active !== false); const J = labJobs(); const rxs = (L().rxToSell || []).length;
  const phToday = (L().bills || []).filter(b => b.date === t && !b.cancelled).reduce((a, b) => a + pharmAmt(b), 0);
  const nowRows = docs.map(d => { const cab = tv.find(v => v.doc === d.id && v.status === 'cabin') || (docs.length === 1 ? tv.find(v => v.status === 'cabin') : null); const w = tv.filter(v => (v.doc === d.id || docs.length === 1) && ['waiting', 'booked'].includes(v.status) && !v.held).length;
    const st = d.status && d.status !== 'in' ? H('stepped out', 'bahar hain') : cab ? `${H('with', 'ke paas')} ${esc(pname(cab.pid))} (${esc(cab.tok)})` : H('cabin empty', 'cabin khaali');
    return row(`<b style="font-weight:600">${esc(d.short || d.name)}</b> <span class="sm">· ${st}</span>`, w ? chip(`${w} ${H('waiting', 'ruke')}`, 'y') : ''); });
  if ((L().boxes || {}).m_stock !== false && (L().stock || []).length) nowRows.push(row(`<b style="font-weight:600">${H('Pharmacy', 'Pharmacy')}</b> <span class="sm">· ${rxs ? `${rxs} ${H('prescription' + (rxs > 1 ? 's' : '') + ' to give', 'parchi dawai deni hai')}` : H('nothing waiting', 'kuch baaki nahi')}</span>`, phToday ? chip(rs(Math.round(phToday)) + ' ' + H('sold', 'bika'), 'g') : ''));
  if ((L().boxes || {}).m_labs !== false && (J.collect.length + J.type.length + J.approve.length)) nowRows.push(row(`<b style="font-weight:600">Lab</b> <span class="sm">· ${[J.collect.length && J.collect.length + ' ' + H('to collect', 'sample lene'), J.type.length && J.type.length + ' ' + H('to type', 'likhne'), J.approve.length && J.approve.length + ' ' + H('to approve', 'approve')].filter(Boolean).join(' · ')}</span>`));
  // last 7 days
  const wk = Array.from({ length: 7 }, (_, i) => addD(t, i - 6)).map(d => [d, net(money(d, d))]); const max = Math.max(1, ...wk.map(x => x[1]));
  const chart = `<div class="zc zp"><div class="msrow"><b style="flex:1">${H('Last 7 days', 'Pichhle 7 din')}</b><span class="sm">${H('money in', 'aaya paisa')} · ${rs(wk.reduce((a, x) => a + x[1], 0))}</span></div>
    <div class="h37bars">${wk.map(([d, v], i) => `<div title="${dLong(d)}: ${rs(v)}"><span class="sm">${v ? k0(v) : '–'}</span><i style="height:${Math.max(3, Math.round(v / max * 100))}px;background:${i === 6 ? '#8A6A1F' : '#E3D6B8'}"></i><span class="sm">${dName(d)}</span></div>`).join('')}</div></div>`;
  // setup line (only while something is left)
  const ds = docs; const steps = [!!(L().name && L().address && L().phone), ds.length > 0 && ds.every(d => d.reg && d.sign), (L().staff || []).length > 1, (L().treatments || []).length > 0, !!L().gstin];
  const left = steps.filter(x => !x).length;
  const quick = [['newp', H('New patient', 'Naya patient'), 'F2', "A.wReset&&A.wReset();A.go('newp')"], ['appt', H('Book appointment', 'Appointment do'), '', "A.go('appt')"], ['close', H('Close the day', 'Din band karo'), '', "A.go('close')"], ['reports', H('Reports', 'Reports'), '', "A.go('reports')"], ['settings', H('Setup & settings', 'Setup aur settings'), '', "A.go('settings')"]].filter(x => ok(x[0]));
  const team = (L().staff || []).filter(s => s.active !== false);
  return wrap(`${H('Good', 'Good')} ${new Date().getHours() < 12 ? H('morning', 'morning') : new Date().getHours() < 17 ? H('afternoon', 'afternoon') : H('evening', 'evening')}, ${esc((me().name || '').replace(/^Dr\.?\s+/i, 'Dr. ').split(' ').slice(0, /^Dr\./i.test(me().name || '') ? 2 : 1).join(' '))}`, `${dLong(t)}${docs.length > 2 ? ' · ' + (() => { const inN = docs.filter(d => d.status === 'in' || !d.status).length; return inN === docs.length ? H(`all ${docs.length} doctors in clinic`, `sabhi ${docs.length} doctor clinic mein`) : H(`${inN} of ${docs.length} doctors in clinic`, `${docs.length} mein se ${inN} doctor clinic mein`); })() : docs.length ? ' · ' + docs.map(d => esc(d.short || d.name) + (d.status === 'in' || !d.status ? H(' in clinic', ' clinic mein') : H(' out', ' bahar'))).join(' · ') : ''}`,
    `<div class="h37g4">${kpi(H('Money in today', 'Aaj aaya paisa'), rs(net(M)), (diff >= 0 ? rs(diff) + H(' more', ' zyada') : rs(-diff) + H(' less', ' kam')) + H(' than last ', ' pichhle ') + dName(addD(t, -7)), diff >= 0 ? GREEN : ORANGE, "A.go('money')")}
     ${kpi(H('Patients today', 'Aaj ke patient'), String(seen + wN + booked), `${seen} ${H('seen', 'dekhe')} · ${wN} ${H('waiting', 'ruke')}${booked ? ` · ${booked} ${H('booked', 'booked')}` : ''}`, '', "A.go('line')")}
     ${kpi(H('Money to collect', 'Lena baaki'), rs(dueAmt), dueAmt ? `${duePeople} ${H('patient' + (duePeople > 1 ? 's' : ''), 'patient')}${oldest ? ` · ${H('oldest', 'sabse purana')} ${dd(days(oldest, t))}` : ''}` : H('nothing due', 'kuch baaki nahi'), dueAmt ? ORANGE : '', "A.go('duesE')")}
     ${msgKpi}</div>
    ${need.length ? nowCard(['!', need[0][0], need[0][1], need[0][2]]) : ''}
    ${doorsRow([
      door("A.go('money')", 'rupee', 'navy', H('Money', 'Paisa'), H('Today, month, by doctor', 'Aaj, mahina, doctor wise')),
      door("A.go('team')", 'users', 'sand', H('Staff', 'Staff'), `${team.length} ${H('people', 'log')}`),
      door("A.go('reports')", 'chart', 'sky', H('Reports', 'Reports'), H('For your CA', 'CA ke liye')),
      door("A.go('duesE')", 'clock', 'rose', H('Money due', 'Baaki paisa'), dueAmt ? rs(dueAmt) : H('Nothing due', 'Kuch baaki nahi')),
      door("A.go('exp')", 'receipt', 'lav', H('Expenses', 'Kharche'), H('Rent, salary, supplies', 'Kiraya, salary, saamaan')),
      door("A.go('settings')", 'settings', 'sage', H('Settings', 'Settings'), left ? H(`${steps.length - left} of ${steps.length} done`, `${steps.length} mein se ${steps.length - left} ho gaye`) : H('Clinic, fees, licence', 'Clinic, fees, licence'))])}
    ${moreLink()}`); }

/* ======================= M2 doctor ======================= */
const VS = [['bp', 'BP', ''], ['pulse', 'Pulse', ''], ['spo2', 'SpO₂', '%'], ['temp', 'Temp', ' °F'], ['sugar', 'Sugar', ''], ['wt', 'Wt', ' kg']];
function docHome() { const t = T(); const cab = inCabin(); const w = waiting().filter(v => v.status === 'waiting');
  const ord = n => n === 1 ? H('first visit', 'pehli baar') : `${n}${n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'} ${H('visit', 'visit')}`;
  const who = (v, big) => { const p = patient(v.pid) || {}; const nv = visitsOf(v.pid).length; const last = rxOf(v.pid).find(r => r.date !== t);
    const vt = v.vitals || {}; const vc = VS.filter(([k]) => vt[k]).map(([k, l, u]) => `${l} ${esc(vt[k])}${u}`).join(' · ');
    const alg = p.allergies && !/^(none|no|nil|nkda)$/i.test(String(p.allergies).trim()) ? p.allergies : '';
    return `<div style="font-size:${big ? 22 : 15}px;font-weight:700">${esc(p.name || '')} <span class="sm" style="font-weight:500;font-size:14px">${esc([p.age ? p.age + ' y' : '', SEX[p.sex] || '', v.tok, ord(nv)].filter(Boolean).join(' · '))}</span></div>
      <div class="sm" style="margin-top:4px">${esc([v.prob ? H('Came for: ', 'Kis liye: ') + v.prob : '', last ? H('Last time ', 'Pichhli baar ') + new Date(last.date + 'T12:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ': ' + [last.finding, (last.meds || []).slice(0, 2).map(m => m.n).join(', ')].filter(Boolean).join(' — ') : ''].filter(Boolean).join(' · '))}</div>
      ${vc || alg ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">${alg ? chip(H('Allergy: ', 'Allergy: ') + esc(alg), 'r') : ''}${vc ? chip(vc, 'n') : ''}</div>` : ''}`; };
  const nx = cab || w[0];
  const hero = nx ? `<div class="zc" style="border:1.5px solid #C9B48A"><div class="zh" style="background:#FFFBF2"><b style="flex:1">${cab ? H('In your cabin', 'Aapke cabin mein') : H('Next patient', 'Agla patient')}</b><span class="sm">${cab ? '' : `${H('waiting', 'ruke')} ${waitMin(nx)} min`}</span></div>
      <div class="h37hero"><div style="flex:1;min-width:0">${who(nx, true)}</div><div style="display:grid;gap:8px">
       ${cab ? `<button class="btn" onclick="A.go('desk')">${H('Open prescription', 'Parchi kholo')}</button>` : `<button class="btn" onclick="A.callIn('${nx.k}').then(()=>A.go('desk'))">${H('Call in & start', 'Bulao aur shuru karo')}</button>`}
       <button class="btn3" onclick="A.doc('out',15)">${H('Step out for a while', 'Thodi der bahar')}</button></div></div></div>`
    : `<div class="zc zp"><b style="font-size:18px">${H('No one is waiting', 'Abhi koi patient nahi')}</b><div class="sm" style="margin-top:4px">${H('Patients appear here the moment reception gives a token.', 'Reception token dete hi yahan dikhenge.')}</div></div>`;
  const rest = cab ? w : w.slice(1);
  const wl = card(H('Waiting for you', 'Aapke liye ruke'), `<span class="sm">${rest.length ? H('in order', 'line se') : ''}</span>`, rest.length ? rest.slice(0, 8).map((v, i) => { const p = patient(v.pid) || {};
    return `<div class="zrow"><span class="zph">${esc(v.tok)}</span><div style="flex:1;min-width:0"><b style="font-weight:600">${esc(p.name || '')}</b> <span class="sm">${esc([p.age ? p.age + ' y' : '', SEX[p.sex] || '', v.kind === 'follow' ? H('follow-up', 'follow-up') : H('new', 'naya'), v.prob].filter(Boolean).join(' · '))}</span></div>${!(v.vitals && Object.keys(v.vitals).length) ? chip(H('no vitals', 'vitals nahi'), 'n') : ''}</div>`; }).join('') + (rest.length > 8 ? empty(`+${rest.length - 8} ${H('more', 'aur')}`) : '') : empty(cab ? H('Nobody else is waiting.', 'Aur koi nahi ruka.') : H('Nobody after this patient.', 'Iske baad koi nahi.')));
  const held = A.heldBlock ? A.heldBlock(true) : '';
  const mine = r => !r.doc || r.doc === curDocId() || allDoctors().length < 2;
  const fu = (L().rx || []).filter(r => r.follow && r.follow >= t && r.follow <= addD(t, 6) && mine(r)).sort((a, b) => a.follow > b.follow ? 1 : -1);
  const labsT = (L().labs || []).filter(x => x.date === t || x.status === 'typed'); const J = labJobs();
  const rep = labsT.slice(0, 5).map(l => { const dg = labDanger(l); return row(`${esc(pname(l.pid))} — ${esc(l.name)}`, dg.length ? chip(H('Danger', 'Khatra') + ': ' + esc(dg.map(x => x[0]).join(', ')), 'r') : l.status === 'typed' ? chip(H('To approve', 'Approve karo'), 'o') : chip(H('New', 'Nayi'), 'n')); }).join('');
  const ad = (L().admissions || []).filter(a => a.status === 'in');
  const ds = done().length;
  return wrap(`${esc(docName(curDocId()) || me().name || '')} · ${H('today', 'aaj')}`, `${dLong(t)} · ${ds} ${H('seen', 'dekhe')} · ${w.length} ${H('waiting', 'ruke')}`,
    `<div class="h37g2"><div class="stg">${hero}${wl}${held}</div><div class="stg">
      ${card(H('Follow-ups due', 'Follow-up aane hain'), `<span class="sm">${H('this week', 'is hafte')}</span>`, fu.length ? fu.slice(0, 6).map(r => row(`<b style="font-weight:600">${esc(pname(r.pid))}</b><div class="sm">${esc(r.finding || (r.meds || []).map(m => m.n).slice(0, 2).join(', '))}</div>`, `<span class="sm">${r.follow === t ? H('Today', 'Aaj') : dName(r.follow)}</span>`)).join('') + (fu.length > 6 ? `<div class="zrow"><a class="link sm" onclick="A.go('follow')">${H('All', 'Sab')} ${fu.length}</a></div>` : '') : empty(H('None this week.', 'Is hafte koi nahi.')))}
      ${card(H('Reports to see', 'Reports dekhni hain'), J.approve.length ? `<a class="link sm" onclick="A.go('labjob',{labTab:'approve'})">${J.approve.length} ${H('to approve', 'approve')}</a>` : `<a class="link sm" onclick="A.go('labs')">${H('All', 'Sab')}</a>`, rep || empty(H('No new reports today.', 'Aaj koi nayi report nahi.')))}
      ${ad.length && ok('ward') ? card(H('Ward round', 'Ward round'), `<a class="link sm" onclick="A.go('ward')">${H('Open', 'Kholo')}</a>`, ad.slice(0, 5).map(a => row(esc(pname(a.pid)), `<span class="sm">${esc(((L().beds || []).find(b => b.id === a.bed) || {}).name || '')}</span>`)).join('')) : ''}
      ${A.oldDrafts ? A.oldDrafts() : ''}
    </div></div>`); }

/* ======================= M3 pharmacist ======================= */
function pharmHome() { const t = T(); const st = L().stock || []; const rxs = L().rxToSell || [];
  const billsT = (L().bills || []).filter(b => b.date === t && !b.cancelled && pharmAmt(b) > 0); const sold = billsT.reduce((a, b) => a + pharmAmt(b), 0);
  const fromRx = billsT.filter(b => b.pid && (L().rx || []).some(r => r.pid === b.pid && r.date === t)).length;
  const exp = []; for (const i of st) for (const b of i.batches || []) if (b.qty > 0 && b.expiry && b.expiry <= addD(t, 60)) exp.push({ i, b, val: b.qty * Number(i.price || 0) }); exp.sort((a, b) => a.b.expiry > b.b.expiry ? 1 : -1);
  const low = st.filter(i => i.qty <= (i.min || 0)).sort((a, b) => a.qty - b.qty);
  const supOf = i => { const b = (i.batches || []).slice().reverse().find(x => x.supplier); return b ? b.supplier : ''; };
  const quick = [['counter', H('Sell medicine', 'Dawai becho'), "A.go('counter')"], ['salesret', H('Sales return', 'Dawai wapas'), "A.go('salesret')"], ['stock', H('Purchase entry', 'Kharid entry'), "A.go('stock',{stView:'pur'})"], ['stock', H('Stock', 'Stock'), "A.go('stock',{stView:'items'})"], ['h1reg', H('H1 register', 'H1 register'), "A.go('h1reg')"]].filter(x => ok(x[0]) || x[0] === 'salesret');
  return wrap(`${H('Pharmacy', 'Pharmacy')} · ${H('today', 'aaj')}`, `${dLong(t)} · ${esc(me().name || '')}`,
    `<div class="h37g4">${kpi(H('Sold today', 'Aaj bika'), rs(Math.round(sold)), `${billsT.length} ${H('bill' + (billsT.length === 1 ? '' : 's'), 'bill')}${fromRx ? ` · ${fromRx} ${H('from prescriptions', 'parchi se')}` : ''}`, '', "A.go('bills')")}
     ${kpi(H('Prescriptions to give', 'Parchi ki dawai deni'), String(rxs.length), rxs.length ? H('from the doctor', 'doctor se') : H('none waiting', 'koi nahi'), rxs.length ? ORANGE : '', "A.go('counter')")}
     ${kpi(H('Expiring in 60 days', '60 din mein expire'), `${exp.length} ${H('batch' + (exp.length === 1 ? '' : 'es'), 'batch')}`, exp.length ? rs(exp.reduce((a, x) => a + x.val, 0)) + H(' at selling price', ' bechne ke daam par') : H('nothing soon', 'jaldi kuch nahi'), exp.length ? ORANGE : '')}
     ${kpi(H('Low stock', 'Kam stock'), `${low.length} ${H('item' + (low.length === 1 ? '' : 's'), 'cheezein')}`, low.length ? H('order soon', 'jaldi mangao') : H('all fine', 'sab theek'), low.length ? ORANGE : '', "A.go('stock',{stView:'items'})")}</div>
    ${rxs.length ? nowCard(['℞', H(`${pname(rxs[0].pid)}'s prescription is waiting`, `${pname(rxs[0].pid)} ki parchi ki dawai deni hai`), H('Give medicine', 'Dawai do'), "A.go('counter')"]) : low.length ? nowCard(['!', H(`${low.length} item${low.length === 1 ? ' is' : 's are'} running low — order soon`, `${low.length} cheezein kam bachi hain — jaldi mangao`), H('Purchase entry', 'Kharid entry'), "A.go('stock',{stView:'pur'})"]) : ''}
    ${doorsRow([
      door("A.go('counter')", 'cart', 'navy', H('Sell medicine', 'Dawai becho'), H('Bill in one go', 'Ek baar mein bill'), rxs.length || ''),
      door("A.go('stock',{stView:'pur'})", 'receipt', 'sand', H('Purchase entry', 'Kharid entry'), H('Supplier bill in', 'Supplier ka bill')),
      door("A.go('stock',{stView:'items'})", 'list', 'sky', H('Stock', 'Stock'), low.length ? H(`${low.length} running low`, `${low.length} kam bachi`) : H('All fine', 'Sab theek')),
      door("A.go('salesret')", 'repeat', 'rose', H('Sales return', 'Dawai wapas'), H('Patient returns medicine', 'Patient dawai lautaye')),
      door("A.go('h1reg')", 'shield', 'lav', H('H1 register', 'H1 register'), H('Schedule H1 medicines', 'Schedule H1 dawai')),
      door("A.go('bills')", 'chart', 'sage', H('My bills', 'Meri bill'), H('Pharmacy bills only', 'Sirf dawai ki bill'))])}
    ${moreLink()}`); }

window.HOME37 = { owner: ownerHome, pharmacist: pharmHome }; // 30 Nov 2026 (Alok): doctor home back to the big cards (home.js docHome); the list version stays in this file unused
// the pharmacy home also opens for an owner from "Needs you" (expiring stock)
SCREENS.pharmhome37 = () => pharmHome();
