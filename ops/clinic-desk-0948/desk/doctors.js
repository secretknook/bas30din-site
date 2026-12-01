/**
 * Doctor master — built the way hospital systems keep doctors (BS Infosystems: Doctor Master, Doctor Consultation Charge,
 * Doctor Schedule Master), in our look:
 *   list  → every doctor with registration, room, department & type, contact & e-sign, OPD rules & quota, today's load, status
 *   page  → Profile · Consultation charges (branch × payer × from-date) · OPD schedule (named sittings, days, slots) · Leave
 * Server: src/domain/doctors.ts (migration 010). The older "fees" and "week" are kept in step there.
 */
import { S, SCREENS, draw, go, inp, area, seg, toolbar, kpis } from '../core.js';
import { L, T, me, allDoctors, branches, manyBr, todayVisits, can } from '../data.js';
import { esc, rs, digits, initials, toast, fmtPhone, dayLong, downloadCsv, hm } from '../util.js';
import { icon } from '../icons.js';

const A = window.A;
const n0 = x => Number(digits(String(x ?? ''))) || 0;
const fld = (label, name, ph = '', extra = '', req = false) => `<div class="fld"><label>${label}${req ? ' <i class="req">*</i>' : ''}</label>${inp(name, ph, extra)}</div>`;
const sel = (label, name, opts, req = false) => `<div class="fld"><label>${label}${req ? ' <i class="req">*</i>' : ''}</label><select class="in" id="f_${name}" onchange="A.field('${name}',this.value)">${opts.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${String(S.f[name] ?? '') === String(v) ? 'selected' : ''}>${esc(l)}</option>`; }).join('')}</select></div>`;
const isOwner = () => me().role === 'owner' || (me().role !== 'doctor' && can('setup'));
const DAYS = [['mon', 'Mon'], ['tue', 'Tue'], ['wed', 'Wed'], ['thu', 'Thu'], ['fri', 'Fri'], ['sat', 'Sat'], ['sun', 'Sun']];
const SHIFTS = [['Morning', '09:00', '13:00'], ['Afternoon', '13:00', '17:00'], ['Evening', '17:00', '21:00'], ['Full day', '09:00', '17:00']];
const brName = id => id ? ((branches().find(b => b.id === id) || {}).name || 'Branch') : 'All branches';
const today = d => { const v = todayVisits().filter(x => x.doc === d.id && x.status !== 'left'); return { n: v.filter(x => x.kind === 'new').length, o: v.filter(x => x.kind !== 'new').length, wait: v.filter(x => x.status === 'waiting').length }; };
const schedText = d => { const on = (d.schedules || []).filter(s => s.on !== false); if (!on.length) return d.days || '—'; return on.map(s => `${s.name} ${s.days.length === 6 && !s.days.includes('sun') ? 'Mon–Sat' : s.days.map(x => x[0].toUpperCase() + x.slice(1, 3)).join(' ')} ${hm(toM(s.from))}–${hm(toM(s.to))}`).join(' · '); };
const toM = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };

/* ================= Doctor master (list) ================= */
SCREENS.doctors = () => {
  if (!isOwner()) { const mine = allDoctors().find(d => d.id === me().doc) || allDoctors()[0]; if (S.docId !== mine.id) S.docId = mine.id; return docPage(mine); }
  if (S.docId === 'new' || allDoctors().some(d => d.id === S.docId)) return S.docId === 'new' ? newDoctor() : docPage(allDoctors().find(d => d.id === S.docId));
  const q = String(S.f.dmq || '').toLowerCase(); const dept = S.f.dmdept || ''; const st = S.dmSt || 'active';
  let list = st === 'inactive' ? (L().inactiveDocs || []) : allDoctors();
  if (dept) list = list.filter(d => d.dept === dept); if (q) list = list.filter(d => [d.name, d.reg, d.phone, d.room, d.dept].join(' ').toLowerCase().includes(q));
  const all = allDoctors(); const depts = [...new Set(all.map(d => d.dept).filter(Boolean))];
  const onDuty = all.filter(d => d.status === 'in').length; const noSign = all.filter(d => !d.sign).length;
  return ['Doctor master', `${all.length} active doctor${all.length > 1 ? 's' : ''}`, `
  ${kpis([['Active doctors', all.length, `${(L().inactiveDocs || []).length} inactive`], ['On duty now', onDuty, all.filter(d => d.status !== 'in').map(d => d.short).join(', ') || 'everyone is in', onDuty < all.length ? 'warn' : 'ok'],
    ['Departments', depts.length || '—', depts.slice(0, 3).join(', ') || 'set one per doctor'], ['E-signature', `${all.length - noSign}/${all.length}`, noSign ? `${noSign} without a signature on prints` : 'all prints signed', noSign ? 'warn' : 'ok']])}<div style="height:14px"></div>
  ${toolbar(`${seg('dmSt', [['active', 'Active'], ['inactive', 'Inactive']])}<div class="qsearch">${icon('search', 15)}<input class="in" id="f_dmq" placeholder="Name, reg. no., mobile, room" value="${esc(S.f.dmq || '')}" oninput="A.field('dmq',this.value);clearTimeout(window._dm);window._dm=setTimeout(()=>A.set('dmSt',S.dmSt||'active'),150)"></div>
    <select class="in" style="width:180px;height:34px" onchange="A.field('dmdept',this.value,true)"><option value="">All departments</option>${depts.map(x => `<option ${dept === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select><span class="sp"></span>
    <button class="btn2" onclick="A.docsCsv()">Excel</button><button class="btn" onclick="A.newDoc()">${icon('userPlus', 16)} Add new doctor</button>`)}
  <div class="card" style="overflow:auto"><table class="t qt dmt"><thead><tr><th>Doctor</th><th>Reg. no. · Room</th><th>Department · Type</th><th>Contact · E-sign</th><th>OPD rules & quota</th><th>Today</th><th>Status</th><th></th></tr></thead><tbody>
  ${list.map(d => { const t = d.active === false ? null : today(d); const qn = d.quota || {};
    return `<tr onclick="A.openDoc('${d.id}')"><td><div class="dmn"><span class="av">${esc(initials(d.name))}</span><div><b>${esc(d.name)}</b><span class="sm">${(() => { const pf = d.prefix || ((L().doctors || []).find(x => x.id === d.id) || {}).prefix || ''; return pf ? 'Token ' + esc(pf) + '-1, 2…' : 'Token 1, 2…'; })()}${d.profile ? ' · ' + esc(d.profile.split('\n')[0].slice(0, 40)) : d.deg ? ' · ' + esc(d.deg) : ''}</span></div></div></td>
      <td><span class="mono">${esc(d.reg || '—')}</span><div class="sm">${d.room ? esc(/^room\b/i.test(d.room) ? d.room : 'Room ' + d.room) : 'No room set'}</div></td><td>${esc(d.dept || '—')}<div class="sm">${esc(d.dtype || 'Consultant')}</div></td>
      <td><span class="mono">${d.phone ? fmtPhone(d.phone) : '—'}</span><div>${d.active === false ? '' : d.sign ? '<span class="tag ok">Sign active</span>' : '<span class="tag">No sign</span>'}</div></td>
      <td class="sm">${d.active === false ? '—' : `Valid ${(d.fees || {}).freeDays || 0} days<br>New ${qn.newMax || '∞'} · Old ${qn.oldMax || '∞'} a day`}</td>
      <td class="sm">${t ? `<b style="color:var(--ink)">${t.n}</b> new${qn.newMax ? '/' + qn.newMax : ''} · <b style="color:var(--ink)">${t.o}</b> old${qn.oldMax ? '/' + qn.oldMax : ''}<br>${t.wait} waiting` : ''}</td>
      <td onclick="event.stopPropagation()"><button class="tgl ${d.active === false ? '' : 'on'}" title="Active / inactive" onclick="A.docActive('${d.id}',${d.active === false})"></button></td>
      <td onclick="event.stopPropagation()" style="white-space:nowrap">${d.active === false ? '' : `<button class="btn3" onclick="A.openDoc('${d.id}','rates')">Rates</button> <button class="btn3" onclick="A.openDoc('${d.id}','sched')">Schedule</button>`}</td></tr>`; }).join('') || `<tr><td colspan="8" class="sm" style="padding:24px">No doctor here.</td></tr>`}</tbody></table></div>`];
};

/* ================= Register new doctor ================= */
function newDoctor() { if (!S.f.nd_init) { Object.assign(S.f, { nd_init: 1, nd_dtype: 'Consultant', nd_dept: L().lists?.dept?.[0] || '', nd_valid: '7', nd_feeNew: String(L().fee || 500), nd_login: '1' }); }
  return ['Register new doctor', 'Doctor master', `<button class="link" onclick="A.set('docId','')">← All doctors</button>${profileForm('nd', true)}`]; }
function profileForm(p, isNew, d = {}) {
  const L0 = L(); const f = S.f; const sign = f[p + '_sign'] ?? d.sign ?? '';
  return `<div class="dform">
  <div class="card"><div class="fsec"><b>1 · Doctor</b><span>Type, department and name</span></div><div class="pad g3">
    ${sel('Doctor type', p + '_dtype', L0.lists?.dtype || ['Consultant'], true)}${sel('Department', p + '_dept', ['', ...(L0.lists?.dept || [])].map(x => [x, x || 'Choose…']), true)}${fld('Doctor name', p + '_name', 'Dr. …', '', true)}
    <div class="fld"><label>Gender</label><div class="seg">${[['M', 'Male'], ['F', 'Female']].map(([k, l]) => `<button class="${f[p + '_gender'] === k ? 'on' : ''}" onclick="A.field('${p}_gender','${k}',true)">${l}</button>`).join('')}</div></div>
    ${fld('Qualifications (under the name on prints)', p + '_deg', 'MBBS, MD (Dermatology)')}${fld('Joined on', p + '_joined', '', 'type="date"')}</div></div>
  <div class="card"><div class="fsec"><b>2 · Contact</b><span>The primary mobile is also the doctor's sign-in</span></div><div class="pad g3">
    ${fld('Primary mobile', p + '_phone', '10 digits', 'inputmode="numeric"', true)}${fld('Secondary contact', p + '_phone2', 'optional', 'inputmode="numeric"')}${fld('Email', p + '_email', 'optional')}
    <div class="fld" style="grid-column:1/-1"><label>Address</label>${area(p + '_addr', '', 2)}</div></div></div>
  <div class="card"><div class="fsec"><b>3 · Registration & room</b><span>Printed on prescriptions and receipts</span></div><div class="pad g3">
    ${fld('Registration no.', p + '_reg', 'e.g. DMC/R/12345', '', true)}${fld('Medical council', p + '_council', 'Delhi Medical Council')}${fld('Room / cabin no.', p + '_room', '2')}${fld('HPR ID (ABDM)', p + '_hpr', 'Healthcare Professional Registry')}
    <div class="fld" style="grid-column:1/-1"><label>Designation / profile</label>${area(p + '_profile', 'Consultant Dermatologist · 12 years · Ex-AIIMS', 2)}</div></div></div>
  <div class="card"><div class="fsec"><b>4 · OPD rules & daily quota</b><span>Reception is stopped (and can override) when the day is full</span></div><div class="pad g4">
    ${fld('Token letter', p + '_prefix', 'A', 'maxlength="2" style="text-transform:uppercase"')}${fld('OPD valid days', p + '_valid', '7', 'inputmode="numeric"')}${fld('Max new patients / day', p + '_maxNew', '0 = no limit', 'inputmode="numeric"')}${fld('Max old patients / day', p + '_maxOld', '0 = no limit', 'inputmode="numeric"')}
    ${isNew ? `${fld('Consultation fee — new ₹', p + '_feeNew', '500', 'inputmode="numeric"')}${fld('Renew (after valid days) ₹', p + '_feeRenew', '300', 'inputmode="numeric"')}${fld('Emergency ₹', p + '_feeEmg', '0', 'inputmode="numeric"')}${manyBr() ? sel('Sits in branch', p + '_br', branches().map(b => [b.id, b.name])) : '<div></div>'}` : ''}
    <div class="hint" style="grid-column:1/-1">Within the valid days a revisit is free (or the revisit rate). ${isNew ? 'Branch-wise and TPA rates come in "Consultation charges" after saving.' : ''}</div></div></div>
  <div class="card"><div class="fsec"><b>5 · Digital signature & sign-in</b><span>PNG/JPG up to 100 KB, white background</span></div><div class="pad" style="display:flex;gap:18px;align-items:center;flex-wrap:wrap">
    <div class="signbox">${sign ? `<img src="${sign}">` : '<span class="sm">No signature</span>'}</div>
    <label class="btn2" style="cursor:pointer">${sign ? 'Change' : 'Upload'} signature<input type="file" accept="image/png,image/jpeg" style="display:none" onchange="A.docSign('${p}',this.files[0])"></label>${sign ? `<button class="link" onclick="A.field('${p}_sign','',true)">Remove</button>` : ''}
    <span class="sp"></span><label class="chk"><input type="checkbox" ${f[p + '_login'] ? 'checked' : ''} onchange="A.field('${p}_login',this.checked?'1':'')"> Doctor signs in on the primary mobile (own queue and prescription pad)</label></div></div>
  <div class="dfoot">${isNew ? `<button class="btn2" onclick="A.set('docId','')">Cancel</button>` : ''}<button class="btn" onclick="A.saveDoc('${p}',${isNew ? "''" : `'${d.id}'`})">${isNew ? 'Register doctor' : 'Save profile'}</button></div></div>`;
}

/* ================= One doctor ================= */
/* What this doctor's consult screen shows. Off = hidden for this doctor only. Queue, prescription and finish are always there. */
function screenTab(d) { const c = (L().docScreen || {})[d.id] || {}; const owner = isOwner();
  const row = (k, l, sub) => { const on = c[k] !== false; return `<div class="permrow"><div><b>${l}</b><span class="sm">${sub}</span></div><button class="tgl ${on ? 'on' : ''}" ${owner ? `onclick="A.run('v8_doc_screen',{id:'${d.id}',k:'${k}',on:${!on}})"` : 'disabled'}></button></div>`; };
  return `<div class="card" style="margin-top:12px;max-width:720px"><div class="fsec"><b>What ${esc(d.name)}'s screen shows</b><span>Switch off what this doctor doesn't use — the screen gets simpler. Queue, prescription and Finish are always there.</span></div><div class="pad">
    ${row('voice', 'Speak the prescription', 'Mic button on the consult screen')}
    ${row('emr', 'Exam, vitals, neuro, sketch (EMR)', 'The "Add to this visit" sections')}
    ${row('spec', 'Gynae / Cardio pads', 'Pregnancy and heart boxes (open by themselves for those doctors)')}</div></div>`; }
function docFormInit(d) {
  if (S.f.dp_for !== d.id) { Object.assign(S.f, { dp_for: d.id, dp_dtype: d.dtype || 'Consultant', dp_dept: d.dept || '', dp_name: d.name, dp_gender: d.gender || '', dp_deg: d.deg || '', dp_joined: d.joined || '', dp_phone: d.phone || '', dp_phone2: d.phone2 || '', dp_email: d.email || '',
      dp_addr: d.address || '', dp_reg: d.reg || '', dp_council: d.council || '', dp_room: d.room || '', dp_hpr: d.hpr || '', dp_profile: d.profile || '', dp_prefix: d.prefix || '', dp_valid: String((d.fees || {}).freeDays ?? ''), dp_maxNew: String(d.maxNew || ''), dp_maxOld: String(d.maxOld || ''), dp_login: d.user ? '1' : '' });
    delete S.f.dp_sign; S.rates = null; S.sched = null; }
}
function docPage(d) { const tab = S.docTab || 'profile'; const own = !isOwner(); docFormInit(d);
  const t = today(d); const qn = d.quota || {};
  return [d.name, `${d.dtype || 'Consultant'}${d.dept ? ' · ' + d.dept : ''} · token ${d.prefix}-`, `${own ? '' : `<button class="link" onclick="A.set('docId','')">← All doctors</button>`}
  <div class="admhead card" style="margin-top:8px"><span class="av lg">${esc(initials(d.name))}</span><div class="g"><b>${esc(d.name)}</b><span class="sm">${esc([d.deg, d.reg && 'Reg. ' + d.reg, d.room && (/^room\b/i.test(d.room) ? d.room : 'Room ' + d.room)].filter(Boolean).join(' · '))}</span><span class="sm">${esc(schedText(d))}</span></div>
    <div class="admfacts"><div><small>Today</small><b>${t.n + t.o}</b><span class="sm">${t.wait} waiting</span></div><div><small>New quota</small><b>${t.n}/${qn.newMax || '∞'}</b></div><div><small>Old quota</small><b>${t.o}/${qn.oldMax || '∞'}</b></div>
      <div><small>Fee now</small><b>${rs((d.fees || {}).new)}</b><span class="sm">renew ${rs((d.fees || {}).follow)}</span></div><div><small>Status</small><b style="color:${d.status === 'in' ? 'var(--ok)' : '#B45309'}">${d.status === 'in' ? 'On duty' : 'Out'}</b></div></div></div>
  <div class="tabs" style="margin-top:14px">${[['profile', 'Profile'], ['rates', 'Consultation charges'], ['sched', 'OPD schedule'], ['leave', 'Leave'], ['screen', "Doctor's screen"]].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" onclick="A.set('docTab','${k}')">${l}</button>`).join('')}</div>
  ${tab === 'profile' ? profileForm('dp', false, d) : tab === 'rates' ? ratesTab(d) : tab === 'sched' ? schedTab(d) : tab === 'screen' ? screenTab(d) : leaveTab(d)}`];
}

/* ---------- Consultation charges: branch × payer × effective date ---------- */
function ratesTab(d) { if (!S.rates) S.rates = JSON.parse(JSON.stringify(d.rates && d.rates.length ? d.rates : [{ br: '', payer: 'General', from: T(), new: (d.fees || {}).new || 0, renew: (d.fees || {}).follow || 0, revisit: 0, emergency: (d.fees || {}).emergency || 0 }]));
  const R = S.rates; const payers = ['General', ...(L().insurers || [])]; const now = rateNow(R, d.br);
  const cell = (i, k) => `<input class="in mono num" style="height:36px;text-align:right" value="${esc(R[i][k] ?? '')}" inputmode="numeric" oninput="S.rates[${i}].${k}=Number(this.value.replace(/\\D/g,''))||0">`;
  return `<div class="card"><div class="pad" style="border-bottom:1px solid var(--line);display:flex;gap:10px;align-items:center"><div><b style="font-size:16px">Doctor consultation charge</b><div class="sm">One row per branch, payer and the date it starts. The newest row up to today is used on tokens.</div></div><span class="sp"></span>
      <button class="btn2" onclick="S.rates.push({br:'',payer:'General',from:'${T()}',new:0,renew:0,revisit:0,emergency:0});A.set('docTab','rates')">＋ Add row</button><button class="btn2" onclick="A.ratesCopy()">Copy last row</button></div>
    <table class="t"><thead><tr>${manyBr() ? '<th>Branch</th>' : ''}<th>Payer</th><th>From date</th><th class="num">New</th><th class="num">Renew</th><th class="num">Revisit</th><th class="num">Emergency</th><th></th></tr></thead><tbody>
    ${R.map((r, i) => `<tr class="${now === r ? 'sel' : ''}">${manyBr() ? `<td><select class="in" style="height:36px" onchange="S.rates[${i}].br=this.value">${[['', 'All branches'], ...branches().map(b => [b.id, b.name])].map(([v, l]) => `<option value="${v}" ${r.br === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></td>` : ''}
      <td><input class="in" style="height:36px" list="payl" value="${esc(r.payer)}" oninput="S.rates[${i}].payer=this.value"></td><td><input class="in" type="date" style="height:36px" value="${esc(r.from)}" onchange="S.rates[${i}].from=this.value;A.set('docTab','rates')"></td>
      <td style="width:110px">${cell(i, 'new')}</td><td style="width:110px">${cell(i, 'renew')}</td><td style="width:110px">${cell(i, 'revisit')}</td><td style="width:110px">${cell(i, 'emergency')}</td>
      <td>${now === r ? '<span class="tag ok">In use today</span>' : ''} <button class="link" onclick="S.rates.splice(${i},1);A.set('docTab','rates')">Remove</button></td></tr>`).join('')}</tbody></table><datalist id="payl">${payers.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    <div class="pad hint">New = first visit · Renew = after the ${(d.fees || {}).freeDays || 0} valid days · Revisit = inside the valid days (0 = free) · Emergency = out of turn. A future "from date" switches the fee by itself on that day. TPA / insurer rows are used for their claims.</div>
    <div class="foot"><button class="btn2" onclick="S.rates=null;A.set('docTab','rates')">Undo changes</button><button class="btn" onclick="A.saveRates('${d.id}')">Save charges</button></div></div>`; }
function rateNow(R, br) { const ok = R.filter(r => (r.payer || 'General') === 'General' && (!r.br || r.br === br) && (!r.from || r.from <= T()));
  ok.sort((a, b) => (Number(!!b.br) - Number(!!a.br)) || String(b.from || '').localeCompare(String(a.from || ''))); return ok[0] || null; }

/* ---------- OPD schedule: named sittings ---------- */
function schedTab(d) { if (!S.sched) S.sched = JSON.parse(JSON.stringify(d.schedules && d.schedules.length ? d.schedules : fromWeek(d)));
  const X = S.sched; const e = S.schEdit ?? -1;
  return `<div class="grid" style="grid-template-columns:minmax(0,1fr) 400px;gap:16px;align-items:start">
  <div class="card"><div class="pad" style="border-bottom:1px solid var(--line)"><b style="font-size:16px">Doctor schedule</b><div class="sm">Patients see these timings on WhatsApp; appointments and the daily quota follow them.</div></div>
    <table class="t"><thead><tr><th>Schedule</th><th>Days</th><th>Time</th><th class="num">New</th><th class="num">Old</th>${manyBr() ? '<th>Branch</th>' : ''}<th>Status</th><th></th></tr></thead><tbody>
    ${X.map((s, i) => `<tr class="${e === i ? 'sel' : ''}" onclick="A.set('schEdit',${i})"><td><b>${esc(s.name)}</b><div class="sm">${esc(s.shift || '')}</div></td><td><div class="daychips mini">${DAYS.map(([k, l]) => `<span class="${s.days.includes(k) ? 'on' : ''}">${l[0]}</span>`).join('')}</div></td>
      <td class="mono">${hm(toM(s.from))} – ${hm(toM(s.to))}</td><td class="num">${s.newSlots || '∞'}</td><td class="num">${s.oldSlots || '∞'}</td>${manyBr() ? `<td class="sm">${esc(brName(s.br))}</td>` : ''}
      <td onclick="event.stopPropagation()"><button class="tgl ${s.on !== false ? 'on' : ''}" onclick="S.sched[${i}].on=S.sched[${i}].on===false;A.set('docTab','sched')"></button></td><td class="sm">Edit</td></tr>`).join('') || '<tr><td colspan="8" class="sm">No schedule yet.</td></tr>'}</tbody></table>
    <div class="foot"><button class="btn2" onclick="S.sched=null;S.schEdit=-1;A.set('docTab','sched')">Undo changes</button><button class="btn" onclick="A.saveSched('${d.id}')">Save schedule</button></div></div>
  ${schedForm(e >= 0 ? X[e] : null, e)}</div>`; }
function fromWeek(d) { const w = d.week || {}; const groups = new Map();
  for (const [k] of DAYS) for (const [a, z] of (w[k] || [])) { const key = a + '-' + z; if (!groups.has(key)) groups.set(key, { from: a, to: z, days: [] }); groups.get(key).days.push(k); }
  return [...groups.values()].map((g, i) => ({ id: 's' + i, name: toM(g.from) < 720 ? 'Morning OPD' : toM(g.from) < 1020 ? 'Afternoon OPD' : 'Evening OPD', shift: toM(g.from) < 720 ? 'Morning' : toM(g.from) < 1020 ? 'Afternoon' : 'Evening', ...g, newSlots: 0, oldSlots: 0, br: '', on: true })); }
function schedForm(s, i) { const F = S.sf || (S.sf = s ? { ...s, days: [...s.days] } : { name: 'Evening OPD', shift: 'Evening', days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'], from: '17:00', to: '21:00', newSlots: 0, oldSlots: 0, br: '', on: true });
  if (s && S.sfFor !== s.id) { S.sf = { ...s, days: [...s.days] }; S.sfFor = s.id; return schedForm(s, i); } if (!s && S.sfFor) { S.sf = null; S.sfFor = null; return schedForm(null, -1); }
  const G = S.sf; const span = Math.max(0, toM(G.to) - toM(G.from));
  return `<div class="card panel"><div class="pad" style="border-bottom:1px solid var(--line)"><b style="font-size:16px">${s ? 'Change schedule' : 'Create new schedule'}</b></div><div class="pad grid" style="gap:14px">
    <div class="fld"><label>Schedule name</label><input class="in" value="${esc(G.name)}" oninput="S.sf.name=this.value"></div>
    <div class="fld"><label>Shift · quick time</label><div class="tapchips">${SHIFTS.map(([n, a, z]) => `<button class="${G.shift === n ? 'on' : ''}" onclick="Object.assign(S.sf,{shift:'${n}',from:'${a}',to:'${z}'});if(!/OPD/.test(S.sf.name)||/Morning|Afternoon|Evening|Full/.test(S.sf.name))S.sf.name='${n} OPD';A.set('docTab','sched')">${n} <span class="sm" style="display:inline">${hm(toM(a))}–${hm(toM(z))}</span></button>`).join('')}</div></div>
    <div class="fld"><label>Days</label><div class="daychips">${DAYS.map(([k, l]) => `<button class="${G.days.includes(k) ? 'on' : ''}" onclick="const d=S.sf.days,j=d.indexOf('${k}');j<0?d.push('${k}'):d.splice(j,1);A.set('docTab','sched')">${l}</button>`).join('')}</div>
      <div style="margin-top:6px"><button class="link" onclick="S.sf.days=['mon','tue','wed','thu','fri','sat'];A.set('docTab','sched')">Mon–Sat</button> · <button class="link" onclick="S.sf.days=['mon','tue','wed','thu','fri','sat','sun'];A.set('docTab','sched')">All days</button></div></div>
    <div class="grid" style="grid-template-columns:1fr 1fr;gap:10px"><div class="fld"><label>From</label><input class="in mono" type="time" value="${G.from}" onchange="S.sf.from=this.value;A.set('docTab','sched')"></div><div class="fld"><label>To</label><input class="in mono" type="time" value="${G.to}" onchange="S.sf.to=this.value;A.set('docTab','sched')"></div></div>
    <div class="timebar"><i style="left:${(toM(G.from) - 360) / 9.6}%;width:${span / 9.6}%"></i><span>6 AM</span><span>12 PM</span><span>6 PM</span><span>10 PM</span></div>
    <div class="grid" style="grid-template-columns:1fr 1fr 1fr;gap:10px"><div class="fld"><label>New patients</label><input class="in mono" inputmode="numeric" value="${G.newSlots || ''}" placeholder="∞" oninput="S.sf.newSlots=Number(this.value)||0"></div><div class="fld"><label>Old patients</label><input class="in mono" inputmode="numeric" value="${G.oldSlots || ''}" placeholder="∞" oninput="S.sf.oldSlots=Number(this.value)||0"></div>
      <div class="fld"><label>Per patient</label><div class="in" style="display:flex;align-items:center;color:var(--mute)">${G.newSlots + G.oldSlots ? Math.round(span / (G.newSlots + G.oldSlots)) + ' min' : '—'}</div></div></div>
    ${manyBr() ? `<div class="fld"><label>Branch</label><select class="in" onchange="S.sf.br=this.value">${[['', 'All branches'], ...branches().map(b => [b.id, b.name])].map(([v, l]) => `<option value="${v}" ${G.br === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>` : ''}</div>
  <div class="foot">${s ? `<button class="btn2" onclick="S.sched.splice(${i},1);S.schEdit=-1;A.set('docTab','sched')">Delete</button><button class="btn2" onclick="S.schEdit=-1;A.set('docTab','sched')">New</button>` : ''}<button class="btn" onclick="A.schedPut(${i})">${s ? 'Update in list' : 'Add to list'}</button></div></div>`; }

/* ---------- Leave ---------- */
function leaveTab(d) { const ls = (L().leaves || []).filter(l => l.doc === d.id).map(l => l.date).sort();
  return `<div class="card pad" style="max-width:720px"><div class="sec" style="margin-top:0">Leave days <span>booked patients are told on WhatsApp</span></div>
    <div class="chips">${ls.map(l => `<span class="chip" onclick="A.run('v8_leave',{date:'${l}',on:false,doc:'${d.id}'},'Leave removed.')">${dayLong(l)} ×</span>`).join('') || '<span class="sm">No leave marked.</span>'}</div>
    <div style="display:flex;gap:10px;margin-top:14px"><input class="in" type="date" id="f_lv" style="width:200px" min="${T()}"><button class="btn" onclick="const v=document.getElementById('f_lv').value;if(v)A.run('v8_leave',{date:v,doc:'${d.id}'},r=>'Leave marked'+(r.told?' · '+r.told+' patients told':'')+'.')">Mark leave</button></div></div>`; }

Object.assign(A, {
  newDoc() { for (const k of Object.keys(S.f)) if (k.startsWith('nd_')) delete S.f[k]; go('doctors', { docId: 'new' }); },
  openDoc(id, tab = 'profile') { go('doctors', { docId: id, docTab: tab, schEdit: -1 }); },
  async docActive(id, on) { if (!on && !confirm('Make this doctor inactive? Old visits and bills stay.')) return; await A.run('v8_doc_active', { id, on }, on ? 'Doctor active again.' : 'Doctor made inactive.'); },
  docSign(p, file) { if (!file) return; if (file.size > 100 * 1024) { toast('Signature must be under 100 KB. Crop it or save as a smaller JPG.', true); return; }
    const r = new FileReader(); r.onload = () => { S.f[p + '_sign'] = r.result; draw(); }; r.readAsDataURL(file); },
  async saveDoc(p, id) { const f = S.f; const g = k => f[p + '_' + k] ?? '';
    for (const [k, l] of [['name', 'doctor name'], ['phone', 'primary mobile'], ['reg', 'registration no.'], ['dept', 'department']]) if (!String(g(k)).trim()) { toast(`Please enter the ${l}.`, true); const x = document.getElementById(`f_${p}_${k}`); if (x) { x.classList.add('bad'); x.focus(); } return; }
    const body = { id: id || undefined, dtype: g('dtype'), dept: g('dept'), name: g('name'), gender: g('gender'), deg: g('deg'), joined: g('joined'), phone: digits(g('phone')), phone2: digits(g('phone2')), email: g('email'), address: g('addr'),
      reg: g('reg'), council: g('council'), room: g('room'), hpr: g('hpr'), profile: g('profile'), prefix: g('prefix'), validDays: n0(g('valid')), maxNew: n0(g('maxNew')), maxOld: n0(g('maxOld')), login: !!g('login'),
      ...(f[p + '_sign'] !== undefined ? { sign: f[p + '_sign'] } : {}), ...(id ? {} : { feeNew: n0(g('feeNew')), feeRenew: n0(g('feeRenew')), feeEmg: n0(g('feeEmg')), br: g('br') }) };
    const r = await A.run('v8_doc_save', body, id ? 'Doctor profile saved.' : 'Doctor registered. Set charges and schedule next.');
    if (r) { if (!id) { for (const k of Object.keys(f)) if (k.startsWith('nd_')) delete f[k]; A.openDoc(r.doc, 'rates'); } else { delete f.dp_for; draw(); } } },
  ratesCopy() { const R = S.rates; const l = R[R.length - 1] || {}; R.push({ ...l, from: T() }); A.set('docTab', 'rates'); },
  async saveRates(id) { if (await A.run('v8_doc_rates', { id, rows: S.rates }, 'Consultation charges saved.')) { S.rates = null; draw(); } },
  schedPut(i) { const G = { ...S.sf, days: [...S.sf.days] }; if (!G.name.trim()) { toast('Write the schedule name.', true); return; } if (!G.days.length) { toast('Pick at least one day.', true); return; } if (G.to <= G.from) { toast('End time must be after start time.', true); return; }
    if (i >= 0) S.sched[i] = G; else S.sched.push({ ...G, id: 's' + Math.random().toString(36).slice(2, 7) }); S.schEdit = -1; S.sf = null; S.sfFor = null; toast('Added to the list. Press Save schedule.'); draw(); },
  async saveSched(id) { if (await A.run('v8_doc_sched', { id, schedules: S.sched }, 'Schedule saved. Timings on WhatsApp updated.')) { S.sched = null; S.schEdit = -1; draw(); } },
  docsCsv() { downloadCsv('doctor-master', ['Name', 'Type', 'Department', 'Reg no', 'Room', 'Mobile', 'Email', 'Token', 'Valid days', 'Max new/day', 'Max old/day', 'Fee new', 'Fee renew', 'E-sign', 'Status'],
    [...allDoctors(), ...(L().inactiveDocs || [])].map(d => [d.name, d.dtype, d.dept, d.reg, d.room, d.phone, d.email || '', d.prefix, (d.fees || {}).freeDays ?? '', d.maxNew || '', d.maxOld || '', (d.fees || {}).new ?? '', (d.fees || {}).follow ?? '', d.sign ? 'Yes' : 'No', d.active === false ? 'Inactive' : 'Active'])); },
});
export { profileForm, ratesTab, schedTab, leaveTab, screenTab, newDoctor, docFormInit };
