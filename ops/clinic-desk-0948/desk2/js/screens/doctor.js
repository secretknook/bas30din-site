/**
 * Doctor desk: the doctor reads, taps and speaks; typing is the last option.
 * Vitals come from reception. Quick sets, "repeat last", and medicines the doctor used before come first.
 * "Bolo" uses the browser's speech recognition (Chrome/Edge, needs internet) to dictate text the doctor checks.
 */
import { pairFlags } from '../clash37.js';
import { S, SCREENS, MODALS, draw, go, chips, inp, area, soon, empty } from '../core.js';
import { api } from '../api.js';
import { L, T, clock, me, doctor, patient, todayVisits, waiting, inCabin, waitMin, rxOf, visitsOf, payState } from '../data.js';
import { $, esc, rs, hm, initials, SEX, dayText, dayLong, addDays, toast, fmtPhone, qrSvg } from '../util.js';
import { printOut, headHtml } from '../print.js';
import * as voice from '../voice.js';
import { emrReset, emrBar, emrOpenSecs, emrChips, emrData, hxMore, examPrint, hxPrint, vitLine, isOpen } from './emr.js';
import { H, curLang } from '../lang.js';
import { gynaeBox, cardioBox, obPrint, cardioPrint, obCalc, obFilled, cardioFilled, isGynaeDoc, isCardioDoc, ecgNames } from './spec.js';

const A = window.A;
const KIND = { new: 'New', follow: 'Follow-up', proc: 'Procedure' };
const VLAB = { wt: ['Weight', 'kg'], bp: ['BP', ''], pulse: ['Pulse', ''], temp: ['Temp', '°F'], spo2: ['SpO₂', '%'], sugar: ['Sugar', ''] };

/** Medicines this clinic wrote before, most used first — for the 3-letter search. */
function knownMeds() {
  const c = new Map(); for (const r of (L().rx || [])) for (const m of (r.meds || [])) { const k = m.n.toUpperCase(); const x = c.get(k) || { n: m.n, how: m.how, brand: m.brand, used: 0 }; x.used++; c.set(k, x); }
  return [...c.values()].sort((a, b) => b.used - a.used);
}
function startRx(v) {
  if (S.rxFor === v.k) return; S.rxFor = v.k; S.meds = []; for (const k of Object.keys(S.f)) if (k.startsWith('rx_')) delete S.f[k];
  S.f.rx_finding = ''; S.f.rx_cc = ''; S.icd = []; S.hx = null; S.hxOpen = false; S.f.rx_advice = ''; S.f.rx_tests = ''; S.f.rx_follow = ''; S.f.rx_dict = ''; S.dict = ''; S.scribeBy = ''; S.teeth = {}; S.eye = {}; S.tooth = ''; S.medEdit = ''; S.dTab = 'rx'; S.c3tab = 'vit'; try { window.scrollTo(0, 0); } catch { } emrReset(v);
  const lr = rxOf(v.pid)[0]; const lo = lr && lr.ob; const c = lo ? obCalc(lo) : {};
  S.ob = lo && lo.preg !== 'no' && c.edd && !c.bad ? { lmp: lo.lmp, g: lo.g, p: lo.p, l: lo.l, a: lo.a, usg: lo.usg, bg: lo.bg, td: lo.td, risk: lo.risk } : {}; for (const k of Object.keys(S.ob)) if (!S.ob[k]) delete S.ob[k];
  S.cardio = lr && lr.cardio ? { rf: lr.cardio.rf, ef: lr.cardio.ef } : {}; for (const k of Object.keys(S.cardio)) if (!S.cardio[k]) delete S.cardio[k];
  const p0 = patient(v.pid) || {}; S.po = { ob: isGynaeDoc() && p0.sex !== 'M' && !(p0.age && +p0.age < 12), cardio: isCardioDoc() };
  if (A.padOpen35) A.padOpen35(v); // 0.9.35: bring back the saved draft + the patient's health answers
}


/* 1 Dec 2026 (Alok): ready-made sets follow this doctor's speciality — a physician never sees "After extraction".
   Starter sets carry their speciality in the id (dental0, skin3…); sets the doctor saved himself always stay. */
const SET_KEY = [[/dent|tooth/i, 'dental'], [/derm|skin|hair/i, 'skin'], [/paed|pediat|child/i, 'child'], [/gyn|obst/i, 'gynae'], [/cardio|heart/i, 'cardio'], [/eye|ophth|optom/i, 'eye'], [/physio|ortho/i, 'physio'], [/general|physician|medicine|family|gp\b|mbbs/i, 'general']];
function mySets() { const all = L().sets || []; const d = doctor(); const t = [d.spec, d.dept].filter(Boolean).join(' ');
  const keys = SET_KEY.filter(([re]) => re.test(t)).map(([, k]) => k); if (!keys.length) return all;
  return all.filter(x => { const m = /^(skin|dental|child|general|eye|gynae|cardio|physio)\d+$/.exec(String(x.id || '')); return !m || keys.includes(m[1]); }); }
/* ---------- speciality sections: dental tooth chart, eye refraction ---------- */
const specOn = k => { const d = doctor(); const own = [d.spec, d.dept].filter(Boolean).join(' '); const t = own || (L().type || ''); /* 1 Dec 2026: this doctor's own speciality decides, the clinic type only when the doctor has none */ const box = (L().boxes || {})['m_' + (k === 'dental' ? 'tooth' : 'eye')] !== false;
  return box && (k === 'dental' ? /dental|dent|tooth/i.test(t) : /eye|ophth|optom/i.test(t)); };
const TF = ['Caries', 'Filled', 'Missing', 'RCT done', 'Crown', 'Mobile', 'Broken', 'Impacted', 'Sensitive'];
const TT = ['Filling', 'RCT', 'Crown', 'Extraction', 'Scaling', 'Implant', 'Bridge', 'Watch'];
function toothChart() { const T0 = S.teeth || (S.teeth = {}); const sel = S.tooth;
  const row = ns => `<div class="trow">${ns.map(n => `<button class="tooth ${T0[n] ? 'has' : ''} ${sel === String(n) ? 'sel' : ''}" title="${T0[n] ? esc(T0[n].f + (T0[n].t ? ' → ' + T0[n].t : '')) : ''}" onclick="A.set('tooth','${n}')"><b>${n}</b>${T0[n] ? `<i>${esc((T0[n].f || T0[n].t || '').slice(0, 4))}</i>` : ''}</button>`).join('')}</div>`;
  return `<div class="rxsec"><label>Teeth <span class="sm">tap a tooth · FDI numbers · upper jaw on top</span></label><div class="tchart">
    <div class="tjaw">${row([18, 17, 16, 15, 14, 13, 12, 11])}<span class="tmid"></span>${row([21, 22, 23, 24, 25, 26, 27, 28])}</div>
    <div class="tjaw">${row([48, 47, 46, 45, 44, 43, 42, 41])}<span class="tmid"></span>${row([31, 32, 33, 34, 35, 36, 37, 38])}</div></div>
    ${sel ? `<div class="tpick"><b>Tooth ${sel}</b><div class="tapchips">${TF.map(f => `<button class="${(T0[sel] || {}).f === f ? 'on' : ''}" onclick="A.toothSet('${sel}','f','${f}')">${f}</button>`).join('')}</div>
      <div class="sm">Plan</div><div class="tapchips">${TT.map(t => `<button class="${(T0[sel] || {}).t === t ? 'on' : ''}" onclick="A.toothSet('${sel}','t','${t}')">${t}</button>`).join('')}${T0[sel] ? `<button onclick="A.toothSet('${sel}','x')">Clear</button>` : ''}</div></div>` : ''}
    ${Object.keys(T0).length ? `<div class="sm" style="margin-top:6px">${Object.entries(T0).map(([n, v]) => `${n}: ${esc([v.f, v.t].filter(Boolean).join(' → '))}`).join(' · ')}</div>` : ''}</div>`; }
const EYE = [['va', 'Vision (distance)', '6/6'], ['nv', 'Near vision', 'N6'], ['sph', 'SPH', '-1.25'], ['cyl', 'CYL', '-0.50'], ['axis', 'AXIS', '180'], ['add', 'ADD', '+1.50'], ['iop', 'IOP (mmHg)', '16']];
function eyeBox() { const E = S.eye || (S.eye = {});
  return `<div class="rxsec"><label>Eye examination & glasses <span class="sm">R = right eye, L = left eye</span></label><table class="t eyet"><thead><tr><th></th>${EYE.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>
    ${['r', 'l'].map(side => `<tr><td><b>${side.toUpperCase()}</b></td>${EYE.map(([k, , ph]) => `<td><input class="in" id="ey_${side}_${k}" value="${esc(E[side + '_' + k] || '')}" placeholder="${ph}" oninput="S.eye['${side}_${k}']=this.value"></td>`).join('')}</tr>`).join('')}</tbody></table>
    <div class="fld" style="margin-top:8px"><label>Glasses advice</label><div class="tapchips">${['Distance', 'Reading', 'Bifocal', 'Progressive', 'Anti-glare', 'Photochromic'].map(x => `<button class="${(E.lens || '').split(', ').includes(x) ? 'on' : ''}" onclick="A.lensTog('${x}')">${x}</button>`).join('')}</div></div></div>`; }

/* ---------- history, ICD-10, generic names ---------- */
const PMH = ['Diabetes', 'High BP', 'Thyroid', 'Asthma', 'PCOS', 'Heart disease', 'Kidney disease', 'Liver disease', 'Epilepsy', 'Pregnant', 'Breastfeeding', 'TB (past)'];
/** Past medical / surgical / drug / family history and allergies — kept on the patient, filled from last time. */
function hxBox(p) { if (!S.hx) { const h = (p.x || {}).hx || {}; S.hx = { pmh: [...(h.pmh || [])], other: h.other || '', psh: h.psh || '', drug: h.drug || '', family: h.family || '', mens: { ...(h.mens || {}) }, pers: { ...(h.pers || {}) }, allergies: p.allergies || '' }; }
  const H = S.hx; const n = H.pmh.length + ['other', 'psh', 'drug', 'family', 'allergies'].filter(k => H[k]).length;
  const tx = (k, l, ph) => `<div class="fld"><label>${l}</label><input class="in" value="${esc(H[k])}" placeholder="${ph}" oninput="S.hx.${k}=this.value"></div>`;
  return `<div class="rxsec hxbox ${S.hxOpen ? 'open' : ''}"><button class="hxh" onclick="A.set('hxOpen',${!S.hxOpen})"><b>History & allergies</b><span class="sm">${n ? [...H.pmh, H.allergies && 'Allergy: ' + H.allergies].filter(Boolean).join(' · ') : 'none noted — tap to add'}</span><i>${S.hxOpen ? '−' : '＋'}</i></button>
    ${S.hxOpen ? `<div class="tapchips">${PMH.map(k => `<button class="${H.pmh.includes(k) ? 'on' : ''}" onclick="A.hxTog('${k}')">${k}</button>`).join('')}</div>
      <div class="grid" style="grid-template-columns:1fr 1fr;gap:10px;margin-top:8px">${tx('allergies', 'Allergies', 'Penicillin, sulpha…')}${tx('other', 'Other illness', 'since when')}${tx('psh', 'Past surgery', 'e.g. Appendix 2015')}${tx('drug', 'Medicines they take', 'e.g. Metformin 500')}${tx('family', 'Family history', 'e.g. Mother — diabetes')}</div><div style="padding:0 14px">${hxMore(p)}</div>` : ''}</div>`; }
const icdFind = q => { const s = String(q).toLowerCase().trim(); if (s.length < 3) return []; const words = s.split(/\s+/).filter(w => w.length > 2);
  // approved C2.4: best match first — the whole phrase, then every word, then any word (so "viral fever" gives B34.9, not B07 viral warts)
  const score = ([c, n, k]) => { const t = (n + ' ' + (k || '')).toLowerCase(); return c.toLowerCase().startsWith(s) ? 4 : (k || '').toLowerCase().split(/\s*,\s*|\s{2,}/).includes(s) || t.includes(s) ? 3 : words.length > 1 && words.every(w => t.includes(w)) ? 2 : words.some(w => t.includes(w)) ? 1 : 0; };
  const r = (cat().icd || []).map(x => [x, score(x)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]); const top = r.length ? r[0][1] : 0;
  return r.filter(x => x[1] >= Math.min(top, 2)).slice(0, 5).map(([[c, n]]) => ({ c, n })); };
const genOf = m => m.gen || ((L().catalog || {}).meds || []).find(x => x.n.toLowerCase() === String(m.n).toLowerCase())?.gen || '';

/* ---------- the prescription pad: speak first, tap second, type last ---------- */
const DOSES = ['1-0-1', '1-0-0', '0-0-1', '1-1-1', '0-1-0', 'SOS', 'twice a day', 'at night', 'once a day', 'once a week'];
const ROUTES = ['Apply on skin', 'Injection IM', 'Injection IV', 'Injection SC', 'Inhaler', 'Nebulise', 'Eye drops', 'Ear drops', 'Nasal spray', 'Under tongue', 'Gargle', 'Per rectal'];
const DAYS = ['3 days', '5 days', '7 days', '10 days', '14 days', '1 month', '2 months', '3 months'];
// approved C2.5: English prescription (or English screen with no pad language set) → English advice lines
const cat = () => { const c = L().catalog || { meds: [], tests: [], dx: [], advice: [] }; const en = L().rxLang === 'en' || curLang() === 'en'; return en && (c.adviceEn || []).length ? { ...c, advice: c.adviceEn } : c; };
const howOf = m => [[m.st, m.unit].filter(Boolean).join(' '), m.dose, m.food, m.days, m.qty ? 'Qty ' + m.qty : ''].filter(Boolean).join(' · ') || m.how || ''; // 0.9.42 strength, unit, qty
const sel = (id, val, opts, on, ph) => `<select class="in rxsel" id="${id}" onchange="${on}"><option value="">${ph}</option>${[...new Set([...(val && !opts.includes(val) ? [val] : []), ...opts])].map(o => `<option ${o === val ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
SCREENS.desk = () => {
  const cab = inCabin(); const w = waiting().filter(v => v.status === 'waiting'); const d = doctor();
  if (cab) startRx(cab);
  A.primary = cab ? () => A.finish(false) : null;
  if (cab) return ['', '', '<!--bare-->' + consult4(cab, w)]; // 30 Nov 2026 consult v4 (Alok approved); consult3 + consult2 kept below, not deleted
  return deskList(cab, w, d);
};
/* 30 Nov 2026: "Waiting patients" opens the line, never the consult. The patient in the cabin sits on top with a way back. */
SCREENS.dwait = () => { const cab = inCabin(); const w = waiting().filter(v => v.status === 'waiting'); A.primary = null; return deskList(cab, w, doctor()); };
function deskList(cab, w, d) {
  const cp = cab ? (patient(cab.pid) || {}) : null;
  if (!document.getElementById('dwl-css')) { const st = document.createElement('style'); st.id = 'dwl-css'; st.textContent = `
.dwl{max-width:920px;display:flex;flex-direction:column;gap:14px}
.dwl .card{padding:0;overflow:hidden}
.dwl .r{display:grid;grid-template-columns:64px 1fr auto auto;align-items:center;gap:16px;padding:14px 20px;border-top:1px solid rgb(0 0 0 / .07);cursor:pointer}
.dwl .r:first-child{border-top:0}.dwl .r:hover{background:rgb(0 0 0 / .025)}
.dwl .tk{font-weight:700;font-variant-numeric:tabular-nums}.dwl .nm{font-weight:600;font-size:16px;display:block}
.dwl .go{font-weight:600;color:#8a6a1f;white-space:nowrap}.dwl .due{font-size:12px;color:#B45309;background:#FEF3C7;border-radius:99px;padding:3px 10px}
.dwl .dwnow{border:1.5px solid #8a6a1f}.dwl .acts{display:flex;gap:10px}.dwl .acts .btn,.dwl .acts .btn2{flex:0 0 auto}
.dwl .held .card{border-radius:14px}`; document.head.appendChild(st); }
  const row = v => { const p = patient(v.pid) || {}; const due = ['later', 'none'].includes(payState(v).s);
    return `<div class="r" onclick="A.callIn('${v.k}')"><span class="tk">${esc(v.tok)}</span><span><span class="nm">${esc(p.name || '')}</span><span class="sm">${esc([p.age ? p.age + ' ' + (p.sex || '') : '', KIND[v.kind] || '', waitMin(v) + ' min'].filter(Boolean).join(' · '))}</span></span>${due ? `<span class="due">${H('Not paid', 'Paise baaki')}</span>` : '<span></span>'}<span class="go">${H('Call in', 'Bulao')}</span></div>`; };
  return [H('Waiting patients', 'Ruke hue patient'), `${d.name} · ${w.length} ${H('waiting', 'ruke hain')}`, `
  <div class="dwl">
    ${cab ? `<div class="card dwnow"><div class="r" onclick="A.go('desk')"><span class="tk">${esc(cab.tok)}</span><span><span class="nm">${esc(cp.name || '')}</span><span class="sm">${H('With you now', 'Abhi aapke paas')}</span></span><span></span><span class="go">${H('Open', 'Kholo')} →</span></div></div>` : ''}
    ${A.heldBlock ? `<div class="held">${A.heldBlock(true)}</div>` : ''}
    <div class="card">${w.map(row).join('') || `<div class="pad sm">${H('No one is waiting.', 'Koi nahi ruka.')}</div>`}</div>
    <div class="acts">${w.length && !cab ? `<button class="btn" onclick="A.callIn()">${H('Call next', 'Agla bulao')} · ${esc(w[0].tok)}</button>` : ''}
      <button class="btn2" onclick="A.doc('${d.status === 'out' ? 'in' : 'out'}',15)">${d.status === 'out' ? H('I am back', 'Main aa gaya') : H('Step out 15 min', '15 min bahar')}</button></div>
    ${A.oldDrafts ? A.oldDrafts() : ''}
  </div>`];
}
/* Earlier consult screen (pre-call pad, with tabs) — kept, not deleted. */
SCREENS.deskPad = () => { const cab = inCabin(); if (cab) startRx(cab); return ['Doctor desk', '', cab ? consTabs(cab) : '']; };
/* ---------- consult v2 (21 Nov 2026, from Alok's "four apps" Doctor › Consult design):
   left = the patient's story (who, what they said, vitals, exam, story so far); right = the prescription paper the doctor fills.
   Every earlier feature stays: speak, repeat last, sets, EMR parts, history & allergies, ICD, tests, advice, follow-up. ---------- */
const ALG = { sulpha: ['sulfa', 'sulpha', 'sulfamethoxazole', 'cotrimoxazole', 'co-trimoxazole', 'sulfasalazine', 'dapsone'], sulfa: ['sulfa', 'sulpha', 'sulfamethoxazole', 'cotrimoxazole', 'sulfasalazine', 'dapsone'],
  penicillin: ['penicillin', 'amoxicillin', 'amoxycillin', 'ampicillin', 'novamox', 'moxikind', 'clavam', 'cloxacillin', 'piperacillin', 'augmentin', 'clavulan'], nsaid: ['aspirin', 'ibuprofen', 'diclofenac', 'aceclofenac', 'naproxen', 'mefenamic', 'ketorolac', 'etoricoxib'],
  aspirin: ['aspirin', 'ibuprofen', 'diclofenac', 'aceclofenac', 'naproxen', 'mefenamic'], cephalosporin: ['cef', 'cephalexin', 'cefixime', 'ceftriaxone', 'cefuroxime', 'cefpodoxime'], sulfa: ['sulfa', 'sulpha', 'sulfamethoxazole', 'cotrimoxazole', 'septran'], sulpha: ['sulfa', 'sulpha', 'sulfamethoxazole', 'cotrimoxazole', 'septran'], quinolone: ['floxacin'], macrolide: ['azithromycin', 'clarithromycin', 'erythromycin'], tetracycline: ['doxycycline', 'minocycline', 'tetracycline'] };
/** Which medicines clash with the written allergy (by name, generic, or the common family of that allergy). */
function allergyClash(allergy, meds) { const words = String(allergy || '').toLowerCase().split(/[,;/]+|\s+and\s+/).map(x => x.trim()).filter(x => x.length > 2);
  if (!words.length) return null; const hits = [];
  for (const m of meds) { const t = `${m.n} ${m.brand || ''} ${genOf(m)}`.toLowerCase(); for (const w of words) { const fam = Object.entries(ALG).find(([k]) => w.includes(k)); const keys = fam ? fam[1] : [w.split(' ')[0]];
    const toks = t.split(/[^a-z]+/).filter(x => x.length >= 4); if (keys.some(k => (k.length > 2 && t.includes(k)) || toks.some(x => k.length >= 6 && k.startsWith(x)))) { hits.push(m.n); break; } } }
  return { words, hits }; }
const MIC2 = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
/* 0.9.29 safety on the pad (approved 29 Nov 2026): allergy on the medicine itself, same salt twice, child dose needs weight, pregnancy, stock at our pharmacy */
const PREG_BAD = ['isotretinoin', 'doxycycline', 'minocycline', 'tetracycline', 'warfarin', 'valproate', 'methotrexate', 'finasteride', 'misoprostol', 'statin', 'atorvastatin', 'rosuvastatin', 'enalapril', 'ramipril', 'losartan', 'telmisartan', 'leflunomide', 'thalidomide'];
const salt = m => (genOf(m) || m.n).toLowerCase().replace(/\d+(\.\d+)?\s*(mg|mcg|g|ml|%)?/g, '').replace(/\b(tab|tablet|cap|capsule|syrup|gel|cream|oint|ointment|drops?)\b/g, '').trim().split(/\s+/)[0] || '';
function medFlags(p, H0, meds, vt) { const all = meds.filter(m => m.n.trim()); const allergy = H0.allergies || p.allergies || ''; const hits = (allergyClash(allergy, all) || { hits: [] }).hits;
  const preg = (H0.pmh || []).some(x => /pregnant|breastfeeding/i.test(x)); const out = {};
  const pf = pairFlags(all, m => `${m.n} ${m.brand || ''} ${genOf(m)}`); // 0.9.37 (M6): medicines that clash with each other
  all.forEach((m, i) => { const f = [...(pf[i] || []).map(([k, t]) => [k, esc(t)])]; const sl = salt(m);
    if (hits.includes(m.n)) f.push(['bad', `${H('Allergy', 'Allergy')}: ${allergy}. ${esc(m.n)} ${H('belongs to it.', 'usi ki dawai hai.')}`]);
    if (sl && all.some((o, j) => j !== i && salt(o) === sl)) f.push(['warn', H(`Same medicine twice on this Rx (${sl}).`, `Ye dawai do baar hai (${sl}).`)]);
    if (preg && PREG_BAD.some(k => `${m.n} ${genOf(m)}`.toLowerCase().includes(k))) f.push(['warn', H('Not safe in pregnancy / feeding — patient history says pregnant or feeding.', 'Pregnancy / doodh pilane mein theek nahi.')]);
    out[m.n + '|' + i] = f; });
  const child = p.age && +p.age < 12 && !vt.wt && all.length; return { flags: out, child, allergy, hits }; }
/* 0.9.40 (PappyJoe gap P06): the medicine list shows the pharmacy stock before the doctor picks. Only when the clinic keeps a pharmacy. */
const stockOf = n => { const t = String(n || '').toLowerCase(); const st = L().stock || []; return st.find(i => i.name.toLowerCase() === t) || st.find(i => i.name.length > 3 && t.includes(i.name.toLowerCase())) || null; };
const stockLabel = n => { if (!(L().stock || []).length) return ''; const i = stockOf(n); if (!i) return H('Not in our pharmacy', 'Pharmacy mein nahi');
  const q = Number(i.qty) || 0, low = Number(i.min || 0); return q <= 0 ? H('Out of stock', 'Stock khatam') : low && q <= low ? H(`Low · ${q} left`, `Kam · ${q} bache`) : H(`In stock ${q}`, `Stock ${q}`); };
const medOpts = C => [...knownMeds(), ...C.meds].slice(0, 400).map(m => { const l = stockLabel(m.n); return `<option value="${esc(m.n)}"${l ? ` label="${esc(l)}"` : ''}>`; }).join('');
const inStock = n => { const st = (L().stock || []).find(i => i.name.toLowerCase() === String(n || '').toLowerCase()); return st ? st.qty : null; };
const flagBox = (fl, i, m) => fl.length ? fl.map(([k, t]) => `<div class="medflag ${k}">${t}${k === 'bad' ? `<div class="mfa"><button class="btn3" onclick="A.rmMed(${i})">${H('Remove it', 'Hata do')}</button><input class="in" placeholder="${H('Giving anyway? Write why (kept on the Rx)', 'Phir bhi de rahe? Kyun likho (parchi par rahega)')}" value="${esc(m.why || '')}" oninput="A.med(${i},'why',this.value)"></div>` : ''}</div>`).join('') : '';
const VR = { bp: v => { const [a, b] = String(v).split('/').map(Number); return a >= 140 || b >= 90 || a < 90 ? 'bad' : ''; }, spo2: v => +v < 94 ? 'bad' : '', temp: v => +v >= 100.4 ? 'bad' : '', sugar: v => +v >= 200 || +v < 70 ? 'bad' : '', pulse: v => +v > 110 || +v < 50 ? 'bad' : '' };
/** 0.9.29 Finish → bill: procedures done in the cabin go to reception's bill (consult fee is added there as before). */
function chargeBox(v) { const tr = (L().treatments || []).filter(t => !/consult|follow|registration|review/i.test(t.n) && Number(t.p) > 0);
  if (!S.charges || S.chargesK !== v.k) { S.charges = []; S.chargesK = v.k; }
  if (!tr.length) return ''; const top = tr.slice(0, 8); const on = S.charges.filter(c => c.on);
  return `<div class="c2chg"><span class="lbl">${H('Done today — goes to the bill', 'Aaj kiya — bill mein jaayega')}</span><div class="tapchips">${top.map(t => { const i = S.charges.findIndex(c => c.n === t.n); const sel = i >= 0 && S.charges[i].on;
    return `<button class="${sel ? 'on' : ''}" onclick="A.chgTog('${esc(t.n).replace(/'/g, "\\'")}',${Number(t.p)},${Number(t.gst || t.g || 0)})">${esc(t.n)} <span class="sm">₹${Number(t.p).toLocaleString('en-IN')}</span></button>`; }).join('')}</div>${on.length ? `<div class="sm">${on.length} ${H('item(s) will wait at reception with the consult fee', 'cheezein consult fee ke saath reception par')}</div>` : ''}</div>`; }
function consult2(v, w) {
  const p = patient(v.pid) || {}; const d = doctor(); const vt = { ...(v.vitals || {}), ...((S.ex || {}).vit || {}) }; const sets = mySets(); const C = cat();
  const rx = rxOf(v.pid).filter(x => !x.newer); const last = rx[0]; const nv = visitsOf(v.pid).length; const labs = (L().labs || []).filter(x => x.pid === v.pid);
  const tests = String(S.f.rx_tests || '').split(',').map(x => x.trim()).filter(Boolean); const H0 = hxInit(p); const allergy = H0.allergies || p.allergies || '';
  const voiceOn = !(L().lic && !L().lic.mods.includes('voice')) && scr('voice'); const ord = n => n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : n + 'th';
  const vline = [p.age ? p.age + ' y' : '', SEX[p.sex] || ''].filter(Boolean).map(esc).join(' · ');
  const prevV = (rx.find(x => x.vitals && Object.keys(x.vitals).length) || {}).vitals || {};
  const vchips = [['bp', 'BP', ''], ['pulse', 'Pulse', ''], ['spo2', 'SpO₂', '%'], ['temp', 'Temp', ' °F'], ['sugar', 'Sugar', ''], ['wt', 'Wt', ' kg']].filter(([k]) => vt[k]).map(([k, l, u]) => { const bad = VR[k] && VR[k](vt[k]); return `<span class="vchip ${bad || ''}">${l} ${esc(vt[k])}${u}${bad ? ' ↑' : ''}${bad && prevV[k] && prevV[k] !== vt[k] ? ` <i>${H('last', 'pichhla')} ${esc(prevV[k])}</i>` : ''}</span>`; }).join('');
  const clash = allergyClash(allergy, S.meds.filter(m => m.n.trim())); const MF = medFlags(p, H0, S.meds, vt);
  const fol = [[addDays(T(), 3), '3 days'], [addDays(T(), 7), '7 days'], [addDays(T(), 14), '14 days'], [addDays(T(), 30), '1 month'], ['', 'Not needed']];
  const story = rx.filter(x => x.finding || (x.meds || []).length).slice(0, 6).map(x => `<span class="sd">${dayText(x.date, T())}</span><span class="st">${esc([x.finding, (x.meds || []).map(m => m.n + (m.how ? ' (' + m.how + ')' : '')).join(', ')].filter(Boolean).join('. '))}${x.follow ? `. ${H('Review', 'Dobara')} ${dayLong(x.follow)}` : ''}.
    <span class="sa"><button class="link" onclick="A.modal('rxview','${x.id}')">${H('Open', 'Kholo')}</button> · <button class="link" onclick="A.copyRx('${x.id}')">${H('Use again', 'Wahi dobara')}</button></span></span>`).join('');
  return `<div class="c2">
  <main class="c2l">
    <div class="c2who"><span class="mono">${esc(v.tok)} · ${nv > 1 ? ord(nv).toUpperCase() + ' ' + H('VISIT', 'VISIT') : H('FIRST VISIT', 'PEHLI BAAR')}${p.uhid ? ' · ' + esc(p.uhid) : ''}</span><h1><button class="link h1link" title="${H('Open the patient page', 'Patient page kholo')}" onclick="A.ppOpen('${v.pid}')">${esc(p.name || '')}</button></h1><span>${vline}</span>${vchips ? `<div class="vchips">${vchips}${(v.vitals || {}).by ? `<span class="sm">${H('taken by', 'liya')} ${esc(v.vitals.by)}</span>` : ''}</div>` : `<div><button class="link" onclick="A.exOpen('vit')">${H('Add vitals', 'Vitals daalo')}</button></div>`}
      ${allergy ? `<span class="c2alg">${H('Allergic to', 'Allergy')}: <b>${esc(allergy)}</b></span>` : ''}</div>
    ${A.hqPad ? A.hqPad(v) : ''}
    ${v.prob ? `<section class="card c2says"><span class="lbl">${H('Patient says', 'Patient ne kaha')}</span><p>“${esc(v.prob)}”</p></section>` : ''}
    <section class="c2story"><span class="lbl">${H('Story so far', 'Ab tak')}</span>${story || `<span class="sd"></span><span class="st sm">${nv > 1 ? H(`Came ${nv - 1} time${nv > 2 ? 's' : ''} before — no notes were written.`, `Pehle ${nv - 1} baar aaye — notes nahi likhe gaye.`) : H('First visit — nothing before.', 'Pehli baar aaye hain — pehle ka kuch nahi.')}</span>`}${story && rx.length < nv - 1 ? `<span class="sd"></span><span class="st sm">${H(`+ ${nv - 1 - rx.length} visit(s) with no notes`, `+ ${nv - 1 - rx.length} visit bina notes`)}</span>` : ''}</section>
    ${labs.length ? `<section class="c2labs"><span class="lbl">${H('Reports & photos', 'Reports')}</span>${labs.slice(0, 4).map(x => `<button onclick="A.modal('labview','${x.id}')"><b>${esc(x.name)}</b><span>${dayText(x.date, T())}${x.vals && x.vals.length ? ' · ' + esc(x.vals.slice(0, 2).map(v2 => v2[0] + ' ' + v2[1]).join(' · ')) : ''}</span></button>`).join('')}<button class="link" onclick="A.modal('labadd','${v.pid}')">＋ ${H('Add report', 'Report jodo')}</button></section>`
      : `<div><button class="link" onclick="A.modal('labadd','${v.pid}')">＋ ${H('Add a report or photo', 'Report ya photo jodo')}</button></div>`}
    <div class="c2emr"><div class="rxsec c2cc"><label>${H('Complaints', 'Shikayat')} <span class="sm">${H('what, since when', 'kya, kab se')}</span></label>${inp('rx_cc', v.prob ? v.prob : 'e.g. Itchy rash on arms since 2 weeks', 'autocomplete="off"')}</div>
      ${emrBar(v)}${emrOpenSecs('top')}${emrOpenSecs('mid')}${hxBox(p)}${specBoxes(p)}${specOn('dental') ? toothChart() : ''}${specOn('eye') ? eyeBox() : ''}</div>
  </main>
  <aside class="c2r">
    <div class="c2act">${voiceOn ? `<button class="btn c2speak ${S.listening ? 'live' : ''}" onclick="A.bolo()">${S.listening ? '<i class="stop"></i> ' + H('Stop', 'Bas') : MIC2 + ' ' + H('Speak', 'Bolo')}</button>` : ''}
      ${last ? `<button class="btn2 c2pill" onclick="A.repeatLast('${v.pid}')">${H('Repeat last Rx', 'Pichhli parchi dobara')}</button>` : ''}
      ${sets.length ? `<span class="sm">${H('My sets', 'Mere sets')}:</span>${[...sets].sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || (b.used || 0) - (a.used || 0)).slice(0, 4).map(s => `<button class="chip c2set" onclick="A.loadSet('${s.id}')">${s.fav ? '★ ' : ''}${esc(s.n)}</button>`).join('')}${sets.length > 4 ? `<select class="in c2more" onchange="if(this.value)A.loadSet(this.value)"><option value="">${H('More', 'Aur')} (${sets.length - 4})…</option>${sets.map(s => `<option value="${s.id}">${esc(s.n)}</option>`).join('')}</select>` : ''}` : ''}</div>
    ${S.listening || S.voiceBusy ? `<div class="c2live"><b>${S.voiceBusy ? H('Writing down what was said…', 'Jo bola woh likh raha hoon…') : H('Listening — speak the whole consult, press Stop when done', 'Sun raha hoon — poora consult bolo, ho jaaye to Bas dabao')}</b>${S.listening ? `<div class="vbar"><span id="vtime">0:00</span><i><b id="vlevel"></b></i></div><div class="sm vprev" id="vprev"></div>` : ''}</div>` : ''}
    <details class="c2type" ${S.f.rx_dict ? 'open' : ''}><summary>${H('…or type your notes and let it fill the paper', '…ya notes likho, parchi khud bhar jaayegi')}</summary>
      <textarea class="in dict" id="f_rx_dict" rows="2" placeholder="${H('e.g. acne grade 2, adapalene gel night 4 weeks, review 2 weeks', 'jaise acne grade 2, adapalene gel raat 4 hafte, 2 hafte baad dikhayein')}" oninput="A.field('rx_dict',this.value);document.getElementById('scribebtn').disabled=!this.value.trim()">${esc(S.f.rx_dict || '')}</textarea>
      <div class="c2tb"><span class="sm">${S.scribeBy ? (S.scribeBy === 'ai' ? '✓ Filled by AI — check it' : '✓ Filled — check it') : 'Hindi / Hinglish / English'}</span><button class="btn2" id="scribebtn" ${S.f.rx_dict ? '' : 'disabled'} onclick="A.scribe()">Make prescription</button></div></details>
    <article class="c2paper">
      <div class="pp-head"><span><b class="serif">${esc(d.name || '')}</b><small>${esc([d.deg, d.reg ? 'Reg. ' + d.reg : ''].filter(Boolean).join(' · '))}</small></span><span class="pp-pt">${esc(p.name || '')} · ${p.age || ''} ${esc((p.sex || '').slice(0, 1))}<br><span class="mono">${dayLong(T())}</span></span></div>
      <div class="pp-dx"><span class="k">${H('Diagnosis', 'Diagnosis')}</span>${inp('rx_finding', last && last.finding ? 'Last time: ' + last.finding : 'Type or speak', 'list="dxlist" autocomplete="off"')}</div>
      ${S.icd.length ? `<div class="icdsel">${S.icd.map((x, i) => `<span class="icd">${esc(x.c)} · ${esc(x.n)}<button onclick="S.icd.splice(${i},1);A.set('screen','desk')">×</button></span>`).join('')}</div>` : ''}
      ${(() => { const m = S.icd.length ? [] : icdFind(S.f.rx_finding || S.f.rx_cc || '').slice(0, 3); return m.length ? `<div class="pp-icd"><span>ICD-10</span>${m.map(x => `<button onclick="A.icdAdd('${x.c}')"><b>${esc(x.c)}</b> ${esc(x.n)}</button>`).join('')}</div>` : ''; })()}
      <span class="pp-rx serif">Rx</span>
      ${MF.child ? `<div class="medflag warn">${H('Child — write the weight (Vitals) to check the dose.', 'Bachcha hai — dose check ke liye wajan likho (Vitals).')} <button class="link" onclick="A.exOpen('vit')">${H('Add weight', 'Wajan daalo')}</button></div>` : ''}
      <div class="medrows pp-meds">${S.meds.map((m, i) => { const fl = MF.flags[m.n + '|' + i] || []; const sq = inStock(m.n); const stk = sq === null ? '' : `<span class="tag ${sq > 0 ? 'ok' : 'warn'} stk">${sq > 0 ? H(`In stock ${sq}`, `Stock ${sq}`) : H('Not in stock', 'Stock nahi')}</span>`;
        return String(S.medEdit) === String(i) ? `<div class="medrow pp-m ${fl.some(f => f[0] === 'bad') ? 'clash' : ''}">${flagBox(fl, i, m)}${stk}<input class="in mname" id="m_n_${i}" value="${esc(m.n)}" data-list="medlist" oninput="A.med(${i},'n',this.value)">
          ${sel('m_d_' + i, m.dose || '', DOSES, `A.med(${i},'dose',this.value,1)`, 'Dose')}${sel('m_f_' + i, m.food || '', ['after food', 'before food'], `A.med(${i},'food',this.value,1)`, 'Food')}${sel('m_y_' + i, m.days || '', DAYS, `A.med(${i},'days',this.value,1)`, 'Days')}
          <div class="medsub">${sel('m_r_' + i, m.route || '', ROUTES, `A.med(${i},'route',this.value,1)`, 'By mouth')}<input class="in mnote" id="m_o_${i}" value="${esc(m.note || '')}" placeholder="Note for patient (e.g. khaali pet, raat ko)" oninput="A.med(${i},'note',this.value)"><button class="link" onclick="A.rmMed(${i})">${H('Remove', 'Hatao')}</button><button class="btn2 ppok" onclick="A.set('medEdit','')">${H('Done', 'Theek hai')}</button></div><div class="mpriv"><span class="sm">🔒 ${H('Private note', 'Apna note')}</span><input class="in" value="${esc(m.priv || '')}" placeholder="${H('Only for you — never printed or sent', 'Sirf aapke liye — print / WhatsApp nahi')}" oninput="A.med(${i},'priv',this.value)"></div>${!m.dose && !m.days && m.how ? `<div class="sm medhow">${esc(m.how)}</div>` : ''}${genOf(m) ? `<div class="sm medhow">Generic: ${esc(genOf(m))}</div>` : ''}</div>`
        : `${flagBox(fl, i, m)}<div class="pp-line ${fl.some(f => f[0] === 'bad') ? 'clash' : ''}" onclick="A.set('medEdit','${i}')" title="${H('Tap to change', 'Badalne ke liye dabao')}"><span class="pn"><b>${esc(m.n)}</b>${stk}<small>${esc([m.food, m.route, m.note, !m.dose && !m.days ? m.how : ''].filter(Boolean).join(' · ') || genOf(m) || H('tap to set dose', 'dose ke liye dabao'))}${m.priv ? ' · 🔒' : ''}</small></span><span class="mono pd">${esc(m.dose || '')}</span><span class="py">${esc(m.days || '')}</span></div>`; }).join('')}
        <input class="in pp-add" id="medq" data-list="medlist" placeholder="＋ ${H('Add a medicine (type 3 letters)', 'Dawai jodo (3 akshar likho)')}" oninput="if(A.isKnown(this.value))A.addMed(this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault();A.addMed(this.value)}"></div>
      <datalist id="medlist">${medOpts(C)}</datalist><datalist id="dxlist">${C.dx.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
      <div class="pp-sec"><span class="k">${H('Tests', 'Jaanch')}</span><div class="tapchips">${[...new Set([...tests, ...C.tests.slice(0, 10)])].map(t => `<button class="${tests.includes(t) ? 'on' : ''}" onclick="A.togTest('${esc(t).replace(/'/g, "\\'")}')">${esc(t)}</button>`).join('')}</div>${inp('rx_tests', 'Other tests, comma between')}</div>
      <div class="pp-sec"><span class="k">${H('Advice', 'Salah')}</span><div class="tapchips">${C.advice.slice(0, 6).map(a => `<button onclick="A.addAdvice('${esc(a).replace(/'/g, "\\'")}')">${esc(a)}</button>`).join('')}</div>${area('rx_advice', 'e.g. Chehra din mein 2 baar hi dhoyein. Dhoop mein sunscreen zaroor.')}</div>
      <div class="pp-foot"><span class="pp-rev"><b>${H('Review', 'Dobara aana')}</b>${chips('rx_follow', fol)}${S.f.rx_follow ? `<span class="sm">${dayLong(S.f.rx_follow)} · WhatsApp reminder</span>` : ''}</span><span class="pp-sign">${d.sign ? `<img src="${d.sign}" alt="">` : esc((d.name || '').replace(/^Dr\.?\s*/i, ''))}</span></div>
    </article>
    ${clash ? `<div class="c2chk ${clash.hits.length ? 'bad' : ''}" role="status">${clash.hits.length ? `⚠ <b>${H('Check', 'Dekh lo')}:</b> ${esc(clash.hits.join(', '))} — ${H('patient is allergic to', 'patient ko allergy hai')} ${esc(allergy)}.` : S.meds.some(m => m.n.trim()) ? `<b>${H('Checked', 'Check kiya')}:</b> ${H('no medicine matches the allergy', 'koi dawai allergy se nahi takraati')} (${esc(allergy)}).` : `${H('Allergy noted', 'Allergy likhi hai')}: ${esc(allergy)}. ${H('Medicines will be checked against it.', 'Dawai likhte hi check hogi.')}`}</div>` : ''}
    ${chargeBox(v)}
    <div class="c2end"><button class="btn c2fin" onclick="A.finish(false,true)">${H('Finish · print & send on WhatsApp', 'Ho gaya · print aur WhatsApp')} <kbd class="kw">F10</kbd></button>
      ${w.length ? `<button class="btn2" onclick="A.finish(true)">${H('Finish · call next', 'Ho gaya · agla patient')} · ${esc(w[0].tok)}</button>` : ''}
      ${A.holdBtn ? A.holdBtn(v) : ''}
      <span class="c2links"><button class="link" onclick="A.modal('rxprev','${v.k}')">Preview pad</button> · <button class="link" onclick="A.saveTemplate()">${H('Save as set', 'Set bana lo')}</button></span></div>
  </aside></div>`;
}

/* ---------- consult v3 (29 Nov 2026, approved "every field visible", PappyJoe-style; Alok's yes on mock 60 v3):
   left = patient card (photo or initials, allergy, conditions, money); top tabs jump to each card;
   every field is a box — vitals tiles, 8 clinical boxes, full medicine rows, follow-up; bottom bar = Finish · call next, with Undo. ---------- */
const C3_UNITS = ['Tab', 'Cap', 'Syrup', 'Gel', 'Cream', 'Ointment', 'Lotion', 'Drops', 'Injection', 'Powder', 'Soap', 'Shampoo', 'Spray', 'Sachet'];
const C3_USE = ['By mouth', ...ROUTES];
const c3title = p => { const a = +p.age || 0; const m = /married/i.test((p.x || {}).marital || ''); if (p.sex === 'M') return a && a < 14 ? 'Master' : 'Mr.'; if (p.sex === 'F') return a && a < 14 ? 'Baby' : (m ? 'Mrs.' : 'Ms.'); return ''; };
/** No photo: Microsoft Fluent person picture (MIT) by sex and age; unknown sex → initials. */
const c3pic = p => { const a = +p.age || 0; const k = p.sex === 'M' ? (a && a < 14 ? 'boy' : 'man') : p.sex === 'F' ? (a && a < 14 ? 'girl' : 'woman') : ''; return k ? `/desk/img/person/${k}.svg` : ''; };
const c3dose = m => { const d = String(m.dose || ''); const x = /^\d-\d-\d$/.test(d) ? d.split('-') : ['', '', '']; return x; };
const c3days = m => { const r = String(m.days || '').match(/^(\d+)\s*(day|week|month)/i); return r ? [r[1], r[2].toLowerCase()] : ['', 'day']; };
function c3box(key, label, val, ph, on) { return `<div class="c3f"><label>${label}</label><div class="c3in"><input class="in" id="c3_${key}" value="${esc(val || '')}" placeholder="${esc(ph)}" oninput="${on}" autocomplete="off"><button class="c3mic" title="${H('Speak into this box', 'Is box mein bolo')}" onclick="A.c3mic('${key}')">${MIC2}</button></div></div>`; }
function consult3(v, w) {
  const p = patient(v.pid) || {}; const x = p.x || {}; const C = cat(); const ex = S.ex || (emrReset(v), S.ex); const H0 = hxInit(p); const allergy = H0.allergies || p.allergies || '';
  const rx = rxOf(v.pid).filter(r => !r.newer); const last = rx[0]; const nv = visitsOf(v.pid).length; const ph = A.photoOf ? A.photoOf(p) : '';
  const sets = mySets(); const voiceOn = !(L().lic && !L().lic.mods.includes('voice')) && scr('voice'); const MF = medFlags(p, H0, S.meds, { ...(v.vitals || {}), ...(ex.vit || {}) });
  const tests = String(S.f.rx_tests || '').split(',').map(t => t.trim()).filter(Boolean); const ps = payState(v); const due = ps.bill && ps.bill.due ? ps.bill.due : 0;
  const vt = ex.vit || (ex.vit = {}); const exam = ex.exam || (ex.exam = {});
  const tile = (k, l, u, ph0) => `<div class="c3vt ${vt[k] ? '' : 'e'} ${vt[k] && VR[k] && VR[k](vt[k]) ? 'bad' : ''}"><label>${l}</label><span><input value="${esc(vt[k] || '')}" placeholder="${ph0 || '—'}" inputmode="decimal" oninput="S.ex.vit.${k}=this.value"><i>${u}</i></span></div>`;
  const kv = (l, val) => val ? `<div><span class="sm">${l}</span><b>${esc(val)}</b></div>` : '';
  const wn = w[0]; const np = wn ? patient(wn.pid) || {} : null;
  const row = (m, i) => { const [dm, dn, dt] = c3dose(m); const [dd, du] = c3days(m); const fl = MF.flags[m.n + '|' + i] || []; const sl = stockLabel(m.n); const sq = inStock(m.n);
    const stk = sl ? `<span class="c3chip ${sq > 0 ? (/Low/.test(sl) ? 'lo' : 'ok') : 'no'} c3stk">${esc(sl)}</span>` : '';
    const ds = (j, val) => `<input class="c3d" value="${esc(val)}" maxlength="3" inputmode="numeric" oninput="A.c3dose(${i},${j},this.value)">`;
    const fd = [['before food', H('Before food', 'Khane se pehle')], ['after food', H('After food', 'Khane ke baad')], ['', H('None', 'Koi nahi')]].map(([k, l]) => `<button class="${(m.food || '') === k ? 'on' : ''}" onclick="A.med(${i},'food','${k}',1)">${l}</button>`).join('');
    return `${flagBox(fl, i, m)}<div class="c3m ${fl.some(f => f[0] === 'bad') ? 'clash' : ''}"><div class="c3r c3r1"><span class="c3n">${i + 1}</span>
      <div class="c3f"><label>${H('Medicine', 'Dawai')}</label><input class="in" value="${esc(m.n)}" data-list="medlist" oninput="A.med(${i},'n',this.value)"><div class="c3sub">${stk}${!m.dose && !m.days && m.how ? `<span class="sm">${H('Last time', 'Pichhli baar')}: ${esc(m.how)}</span>` : ''}</div></div>
      <div class="c3f"><label>${H('Strength', 'Strength')}</label><input class="in" value="${esc(m.st || '')}" placeholder="500 mg" oninput="A.med(${i},'st',this.value)"></div>
      <div class="c3f"><label>${H('Unit', 'Unit')}</label><select class="in" onchange="A.med(${i},'unit',this.value,1)"><option value="">—</option>${C3_UNITS.map(u => `<option ${m.unit === u ? 'selected' : ''}>${u}</option>`).join('')}</select></div>
      <div class="c3f"><label>${H('Duration', 'Kitne din')}</label><div class="c3du"><input class="in" value="${esc(dd)}" inputmode="numeric" oninput="A.c3days(${i},this.value,null)"><select class="in" onchange="A.c3days(${i},null,this.value)">${[['day', H('Days', 'Din')], ['week', H('Weeks', 'Hafte')], ['month', H('Months', 'Mahine')]].map(([k, l]) => `<option value="${k}" ${du === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
      <button class="c3x" title="${H('Remove', 'Hatao')}" onclick="A.rmMed(${i})">×</button></div>
      <div class="c3r c3r2"><span></span>
      <div class="c3f"><label>${H('Morning · Noon · Night', 'Subah · Dopahar · Raat')}</label><div class="c3ds">${ds(0, dm)}${ds(1, dn)}${ds(2, dt)}</div></div>
      <div class="c3f"><label>${H('When', 'Kab')}</label><div class="c3seg">${fd}</div></div>
      <div class="c3f"><label>${H('Usage', 'Kaise lena')}</label><select class="in" onchange="A.med(${i},'route',this.value==='By mouth'?'':this.value,1)">${C3_USE.map(u => `<option ${(m.route || 'By mouth') === u ? 'selected' : ''}>${u}</option>`).join('')}</select></div>
      <div class="c3f"><label>${H('Qty to give', 'Kitna dena')}</label><input class="in" value="${esc(m.qty || '')}" placeholder="10 tab" oninput="A.med(${i},'qty',this.value)"></div><span></span></div>
      <div class="c3r c3r3"><span></span>
      <div class="c3f"><label>${H('Note on the paper', 'Parchi par note')}</label><input class="in" value="${esc(m.note || '')}" placeholder="${H('Prints for the patient', 'Patient ke liye chhapega')}" oninput="A.med(${i},'note',this.value)"></div>
      <div class="c3f"><label>${H('Private note', 'Apna note')}</label><input class="in" value="${esc(m.priv || '')}" placeholder="${H('Only you see it', 'Sirf aap dekhenge')}" oninput="A.med(${i},'priv',this.value)"></div><span></span></div></div>`; };

  const card = (id, ico, t, sub, body, extra = '') => `<section class="card c3c" id="c3s_${id}"><div class="c3h"><span class="c3i">${ico}</span><div><b>${t}</b><span class="sm">${sub}</span></div>${extra}</div>${body}</section>`;
  const TABS = [['vit', H('Vitals', 'Vitals')], ['notes', H('Clinical notes', 'Clinical notes')], ['tests', H('Tests', 'Jaanch')], ['meds', H('Medicines', 'Dawaiyan')], ['fu', H('Follow-up', 'Dobara')]];
  const fol = [[addDays(T(), 3), '3 days'], [addDays(T(), 7), '1 week'], [addDays(T(), 14), '2 weeks'], [addDays(T(), 30), '1 month']];
  const U = S.undo && S.undo.at > Date.now() - 120000 ? S.undo : null;
  return `<div class="c3top">${wn ? `<button class="c3next" onclick="A.modal('dqueue')"><span class="tk">${esc(wn.tok)}</span><span><b>${H('Next', 'Agla')}: ${esc(np.name || '')}</b><span class="sm">${esc([np.age ? np.age + ' ' + (np.sex || '') : '', KIND[wn.kind] || '', H(`waiting ${waitMin(wn)} min`, `${waitMin(wn)} min se`), wn.vitals && Object.keys(wn.vitals).length ? H('vitals done', 'vitals ho gaye') : H('no vitals', 'vitals nahi')].filter(Boolean).join(' · '))}</span></span></button>${w.length > 1 ? `<span class="sm">${H(`${w.length - 1} more waiting`, `${w.length - 1} aur ruke hain`)}</span>` : ''}` : `<span class="sm">${H('No one else waiting', 'Aur koi nahi ruka')}</span>`}
    <span class="sp"></span>${A.heldMini ? A.heldMini() : ''}<button class="btn2" style="height:40px" onclick="A.doc('${doctor().status === 'out' ? 'in' : 'out'}',15)">${doctor().status === 'out' ? H('I am back', 'Main aa gaya') : H('Step out 15 min', '15 min bahar')}</button></div>
  <div class="c3">
   <aside class="card c3pt">
    <div class="c3ph" onclick="A.pEditOpen&&A.pEditOpen('${v.pid}')" title="${H('Add or change the photo', 'Photo jodo ya badlo')}">${ph ? `<img src="${ph}" alt="">` : c3pic(p) ? `<img class="pic" src="${c3pic(p)}" alt="">` : `<span>${esc(initials(p.name || ''))}</span>`}${ph ? '' : `<em>📷 ${H('Add photo', 'Photo')}</em>`}</div>
    <div class="c3who"><span class="lab">${esc(v.tok)} · ${nv > 1 ? H(`Visit ${nv}`, `${nv}vi baar`) : H('First visit', 'Pehli baar')}</span><h1><button class="link h1link" onclick="A.ppOpen('${v.pid}')">${esc([c3title(p), p.name].filter(Boolean).join(' '))}</button></h1>
      <span class="sm">${esc([p.age ? p.age + ' y' : '', SEX[p.sex] || '', p.uhid, p.phone ? fmtPhone(p.phone) : ''].filter(Boolean).join(' · '))}</span>
      <div class="c3al">${allergy ? `<span class="c3chip r">⚠ ${H('Allergy', 'Allergy')}: ${esc(allergy)}</span>` : `<span class="c3chip">${H('No known allergy', 'Koi allergy nahi')}</span>`}</div></div>
    <div class="c3kv">${kv(H('Blood group', 'Blood group'), x.blood)}${kv(H('Conditions', 'Bimari'), (H0.pmh || []).join(', '))}${kv(H('Takes now', 'Abhi le rahe'), H0.drug)}${kv(H('Money due', 'Baaki'), due ? rs(due) : '')}${kv(H('Insurance', 'Insurance'), x.insCo ? x.insCo + (x.insNo ? ' · ' + x.insNo : '') : '')}${kv(H('Visit', 'Visit'), KIND[v.kind] || '')}${kv(H('Patient says', 'Patient ne kaha'), v.prob)}</div>
    ${A.hqPad ? `<details class="c3hq"><summary>${H('Before the visit — answers', 'Visit se pehle — jawab')}</summary>${A.hqPad(v)}</details>` : ''}
    <div class="c3last"><span class="lab">${H('Last visits', 'Pichhli visits')}</span>${last ? rx.slice(0, 2).map(r => `<div class="c3lv"><b>${dayText(r.date, T())}${r.finding ? ' · ' + esc(r.finding) : ''}</b><span class="sm">${esc((r.meds || []).map(m => m.n).join(', '))}</span><span><button class="link" onclick="A.modal('rxview','${r.id}')">${H('Open', 'Kholo')}</button> · <button class="link" onclick="A.copyRx('${r.id}')">${H('Repeat', 'Dobara')}</button></span></div>`).join('') : `<span class="sm">${nv > 1 ? H('No notes written before', 'Pehle notes nahi likhe') : H('First visit — nothing before', 'Pehli baar — pehle ka kuch nahi')}</span>`}
      <button class="btn3" style="width:100%;justify-content:center;margin-top:8px" onclick="A.ppOpen('${v.pid}')">${H('Past prescriptions · photos · reports', 'Purani parchi · photo · report')}</button></div>
   </aside>
   <main class="c3main">
    <div class="c3tabs">${TABS.map(([k, l]) => `<button class="${(S.c3tab || 'vit') === k ? 'on' : ''}" onclick="A.c3go('${k}')">${l}</button>`).join('')}<span class="sp"></span>
      ${voiceOn ? `<button class="btn3 ${S.listening ? 'live' : ''}" onclick="A.bolo()">${S.listening ? '■ ' + H('Stop', 'Bas') : MIC2 + ' ' + H('Speak', 'Bolo')}</button>` : ''}
      ${last ? `<button class="btn3" onclick="A.repeatLast('${v.pid}')">↻ ${H('Repeat last', 'Pichhli dobara')}</button>` : ''}
      ${A.fmOpen ? `<button class="btn3" onclick="A.fmOpen('${v.pid}')">▤ ${H('Forms', 'Forms')}</button>` : ''}
      ${sets.length ? `<select class="in c3sets" onchange="if(this.value){A.loadSet(this.value);this.value=''}"><option value="">${H('Sets', 'Sets')} ▾</option>${[...sets].sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || (b.used || 0) - (a.used || 0)).map(s => `<option value="${s.id}">${s.fav ? '★ ' : ''}${esc(s.n)}</option>`).join('')}</select>` : ''}</div>
    ${S.listening || S.voiceBusy ? `<div class="c2live"><b>${S.voiceBusy ? H('Writing down what was said…', 'Jo bola woh likh raha hoon…') : H('Listening — speak the whole consult, press Stop when done', 'Sun raha hoon — poora consult bolo, ho jaaye to Bas dabao')}</b>${S.listening ? `<div class="vbar"><span id="vtime">0:00</span><i><b id="vlevel"></b></i></div><div class="sm vprev" id="vprev"></div>` : ''}</div>` : ''}
    ${S.scribeBy ? `<div class="okbox" style="margin-bottom:12px">${S.scribeBy === 'ai' ? H('Filled from what you said — check every box.', 'Aapke bole se bhara — har box check karein.') : H('Filled — check every box.', 'Bhar diya — har box check karein.')}</div>` : ''}
    ${card('vit', '♥', H('Vitals', 'Vitals'), v.vitals && Object.keys(v.vitals).length ? H('Filled by the nurse — tap to change. Leave blank what wasn\'t measured.', 'Nurse ne bhara — badalne ke liye tap karein.') : H('Leave blank what wasn\'t measured.', 'Jo naapa nahi, khaali chhodein.'),
      `<div class="c3vts">${tile('temp', '🌡 ' + H('Temperature', 'Bukhar'), '°F')}${tile('pulse', '♥ ' + H('Pulse', 'Pulse'), 'bpm')}${tile('bp', '◐ BP', 'mmHg')}${tile('wt', '⚖ ' + H('Weight', 'Wajan'), 'kg')}${tile('spo2', 'O₂ SpO2', '%')}${tile('ht', '↕ ' + H('Height', 'Lambai'), 'cm')}${tile('sugar', '💧 ' + H('Sugar', 'Sugar'), 'mg/dL')}${tile('rr', '≋ ' + H('Breathing', 'Saans'), '/min')}</div>`)}
    ${card('notes', '🩺', H('Clinical notes', 'Clinical notes'), H('Type, or press the mic on any box and speak', 'Likhein, ya kisi bhi box ka mic dabakar bolein'),
      `<div class="c3g2">${c3box('cc', H('Chief complaints', 'Shikayat'), S.f.rx_cc, v.prob || H('What, since when', 'Kya, kab se'), "S.f.rx_cc=this.value")}
        ${c3box('hx', H('Medical history', 'Purani bimari'), H0.other, (H0.pmh || []).length ? (H0.pmh || []).join(', ') : H('Past illness, surgery', 'Pehle ki bimari, operation'), "S.hx.other=this.value")}
        ${c3box('obs', H('Observations', 'Jaanch mein dekha'), exam.other, H('What you see on examination', 'Dekhne par kya mila'), "S.ex.exam.other=this.value")}
        ${c3box('inv', H('Investigations', 'Reports'), ex.inv, H('Results of tests already done', 'Pehle ki jaanch ke result'), "S.ex.inv=this.value")}
        <div class="c3f"><label>${H('Diagnosis', 'Diagnosis')}</label><div class="c3in"><input class="in" id="c3_dx" value="${esc(S.f.rx_finding || '')}" placeholder="${esc(last && last.finding ? H('Last time: ', 'Pichhli baar: ') + last.finding : H('Type or speak', 'Likhein ya bolein'))}" data-list="dxlist" oninput="S.f.rx_finding=this.value;clearTimeout(window._c3dx);window._c3dx=setTimeout(()=>draw(),900)" autocomplete="off"><button class="c3mic" onclick="A.c3mic('dx')">${MIC2}</button></div>
          ${S.icd.length ? `<div class="icdsel">${S.icd.map((x2, i) => `<span class="icd">${esc(x2.c)} · ${esc(x2.n)}<button onclick="S.icd.splice(${i},1);draw()">×</button></span>`).join('')}</div>` : (() => { const m = icdFind(S.f.rx_finding || S.f.rx_cc || '').slice(0, 3); return m.length ? `<div class="pp-icd"><span>ICD-10</span>${m.map(x2 => `<button onclick="A.icdAdd('${x2.c}')"><b>${esc(x2.c)}</b> ${esc(x2.n)}</button>`).join('')}</div>` : ''; })()}</div>
        ${c3box('tx', H('Treatment plan', 'Ilaaj'), ex.tx, H('Plan, or what was done today (printed)', 'Plan, ya aaj kya kiya (chhapega)'), "S.ex.tx=this.value")}
        ${c3box('note', H('Private notes', 'Apne notes'), ex.note, H('Only doctors see it — not printed', 'Sirf doctor dekhenge — nahi chhapega'), "S.ex.note=this.value")}
        ${c3box('adv', H('Advice', 'Salah'), S.f.rx_advice, H('Prints for the patient', 'Patient ke liye chhapega'), "S.f.rx_advice=this.value")}</div>
      <div class="tapchips" style="margin-top:10px"><span class="sm" style="align-self:center">${H('Quick advice', 'Jaldi salah')}:</span>${C.advice.slice(0, 6).map(a => `<button onclick="A.addAdvice('${esc(a).replace(/'/g, "\\'")}')">${esc(a)}</button>`).join('')}</div>
      ${emrOpenSecs('top')}${emrOpenSecs('mid')}${specBoxes(p)}${specOn('dental') ? toothChart() : ''}${specOn('eye') ? eyeBox() : ''}`)}
    ${card('tests', '🧪', H('Tests', 'Jaanch'), H('Tap to add — goes to the lab with the patient', 'Tap karke jodein — lab ko jaayega'),
      `<div class="tapchips">${[...new Set([...tests, ...C.tests.slice(0, 12)])].map(t => `<button class="${tests.includes(t) ? 'on' : ''}" onclick="A.togTest('${esc(t).replace(/'/g, "\\'")}')">${tests.includes(t) ? '✓ ' : '+ '}${esc(t)}</button>`).join('')}</div><div style="margin-top:10px">${inp('rx_tests', H('Other tests, comma between', 'Aur jaanch, comma lagakar'))}</div>`)}
    ${card('meds', '💊', H('Medicines', 'Dawaiyan'), H('Morning – noon – night. Stock shows while you type.', 'Subah – dopahar – raat. Likhte hi stock dikhta hai.'),
      `${MF.child ? `<div class="medflag warn">${H('Child — write the weight in Vitals to check the dose.', 'Bachcha hai — dose check ke liye Vitals mein wajan likho.')}</div>` : ''}${S.meds.map(row).join('')}
       <div class="c3add"><input class="in" id="medq" data-list="medlist" placeholder="＋ ${H('Add medicine — type 3 letters', 'Dawai jodo — 3 akshar likho')}" oninput="if(A.isKnown(this.value))A.addMed(this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault();A.addMed(this.value)}"></div>
       <datalist id="medlist">${medOpts(C)}</datalist><datalist id="dxlist">${C.dx.map(d => `<option value="${esc(d)}">`).join('')}</datalist>`)}
    ${card('fu', '📅', H('Instructions & follow-up', 'Hidayat aur dobara aana'), H('Next review gets a WhatsApp reminder that morning', 'Us subah WhatsApp reminder jaayega'),
      `<div class="c3fu"><div class="c3f"><label>${H('Next review — date', 'Dobara — tareekh')}</label><input class="in" type="date" min="${T()}" value="${esc(S.f.rx_follow || '')}" onchange="S.f.rx_follow=this.value;draw()"><div class="tapchips" style="margin-top:6px">${fol.map(([d, l]) => `<button class="${S.f.rx_follow === d ? 'on' : ''}" onclick="S.f.rx_follow='${d}';draw()">${l}</button>`).join('')}<button class="${S.f.rx_follow ? '' : 'on'}" onclick="S.f.rx_follow='';draw()">${H('Not needed', 'Zaroorat nahi')}</button></div></div>
        <div class="c3f"><label>${H('Time', 'Samay')}</label><input class="in" type="time" value="${esc(S.f.rx_ftime || '')}" onchange="S.f.rx_ftime=this.value" ${S.f.rx_follow ? '' : 'disabled'}></div></div>
      ${chargeBox(v)}`)}
    ${(() => { const cl = allergyClash(allergy, S.meds.filter(m => m.n.trim())); return cl && cl.hits.length ? `<div class="c2chk bad" role="status">⚠ <b>${H('Check', 'Dekh lo')}:</b> ${esc(cl.hits.join(', '))} — ${H('patient is allergic to', 'patient ko allergy hai')} ${esc(allergy)}.</div>` : ''; })()}
   </main>
  </div>
  <div class="c3bar">${U ? `<span class="c3undo">${H(`${esc(U.name)} finished`, `${esc(U.name)} ho gaya`)} · <button class="link" onclick="A.c3undo()">${H('Undo', 'Wapas')}</button></span>` : ''}<span class="sp"></span>
    <button class="btn3" onclick="A.modal('rxprev','${v.k}')">${H('Preview', 'Dekho')}</button><button class="btn3" onclick="A.saveTemplate()">${H('Save as set', 'Set banao')}</button>${A.holdBtn ? A.holdBtn(v) : ''}
    <button class="btn3" onclick="A.finish(false,true)">${H('Finish · print', 'Ho gaya · print')}</button>
    <button class="btn c3fin" onclick="A.finish(${wn ? 'true' : 'false'})">${wn ? H(`Finish · call ${esc(wn.tok)} ${esc(np.name || '')}`, `Ho gaya · ${esc(wn.tok)} ${esc(np.name || '')} ko bulao`) : H('Finish · send on WhatsApp', 'Ho gaya · WhatsApp bhejo')} <kbd class="kw">F10</kbd> →</button></div>`;
}
/* 30 Nov 2026 — consult v4 (Alok approved the mockup): one patient strip on top; left = today, last visit, files;
   right = the paper order (vitals → complaints/findings/diagnosis → ℞ → tests → advice/plan → next review).
   No ready-made option chips: suggestions appear only while the doctor types (datalists from his own history).
   No helper sentences; one mic shows on the box being typed in. Every feature of consult3 is kept. */
function consult4(v, w) {
  const p = patient(v.pid) || {}; const x = p.x || {}; const C = cat(); const ex = S.ex || (emrReset(v), S.ex); const H0 = hxInit(p); const allergy = H0.allergies || p.allergies || '';
  const rx = rxOf(v.pid).filter(r => !r.newer); const last = rx[0]; const nv = visitsOf(v.pid).length; const ph = A.photoOf ? A.photoOf(p) : '';
  const sets = mySets(); const voiceOn = !(L().lic && !L().lic.mods.includes('voice')) && scr('voice'); const MF = medFlags(p, H0, S.meds, { ...(v.vitals || {}), ...(ex.vit || {}) });
  const tests = String(S.f.rx_tests || '').split(',').map(t => t.trim()).filter(Boolean); const ps = payState(v); const due = ps.bill && ps.bill.due ? ps.bill.due : 0;
  const vt = ex.vit || (ex.vit = {}); const exam = ex.exam || (ex.exam = {});
  const tile = (k, l, u) => `<div class="c4vt ${vt[k] ? '' : 'e'} ${vt[k] && VR[k] && VR[k](vt[k]) ? 'bad' : ''}"><label>${l}</label><span><input value="${esc(vt[k] || '')}" placeholder="—" inputmode="decimal" oninput="S.ex.vit.${k}=this.value"><i>${u}</i></span></div>`;
  const kv = (l, val) => val ? `<div class="c4kv"><span>${l}</span><b>${esc(val)}</b></div>` : '';
  const wn = w[0]; const np = wn ? patient(wn.pid) || {} : null;
  const box = (key, label, val, on, list) => `<div class="c4f"><label for="c3_${key}">${label}</label><div class="c4in"><input class="in" id="c3_${key}" value="${esc(val || '')}" oninput="${on}"${list ? ` list="${list}" autocomplete="off"` : ''}><button class="c4mic" tabindex="-1" onclick="A.c3mic('${key}')">${MIC2}</button></div></div>`;
  const past = (k) => [...new Set((L().rx || []).map(r => r[k]).filter(Boolean).map(String))].slice(0, 300);
  const U = S.undo && S.undo.at > Date.now() - 120000 ? S.undo : null;
  const TABS = [['vit', H('Vitals', 'Vitals')], ['notes', H('Notes', 'Notes')], ['meds', H('Medicines', 'Dawaiyan')], ['tests', H('Tests', 'Jaanch')], ['fu', H('Follow-up', 'Dobara')]];
  // medicine rows: same fields as v3, labels only
  const row = (m, i) => { const [dm, dn, dt] = c3dose(m); const [dd, du] = c3days(m); const fl = MF.flags[m.n + '|' + i] || []; const sl = stockLabel(m.n); const sq = inStock(m.n);
    const stk = sl ? `<span class="c3chip ${sq > 0 ? (/Low/.test(sl) ? 'lo' : 'ok') : 'no'} c3stk">${esc(sl)}</span>` : '';
    const ds = (j, val) => `<input class="c3d" value="${esc(val)}" maxlength="3" inputmode="numeric" oninput="A.c3dose(${i},${j},this.value)">`;
    const fd = [['before food', H('Before food', 'Khane se pehle')], ['after food', H('After food', 'Khane ke baad')], ['', H('Any time', 'Kabhi bhi')]].map(([k, l]) => `<button class="${(m.food || '') === k ? 'on' : ''}" onclick="A.med(${i},'food','${k}',1)">${l}</button>`).join('');
    return `${flagBox(fl, i, m)}<div class="c4m ${fl.some(f => f[0] === 'bad') ? 'clash' : ''}"><div class="c3r c3r1"><span class="c3n">${i + 1}</span>
      <div class="c3f"><label>${H('Medicine', 'Dawai')}</label><input class="in" value="${esc(m.n)}" data-list="medlist" oninput="A.med(${i},'n',this.value)"><div class="c3sub">${stk}${!m.dose && !m.days && m.how ? `<span class="sm">${H('Last time', 'Pichhli baar')}: ${esc(m.how)}</span>` : ''}</div></div>
      <div class="c3f"><label>${H('Strength', 'Strength')}</label><input class="in" value="${esc(m.st || '')}" oninput="A.med(${i},'st',this.value)"></div>
      <div class="c3f"><label>${H('Unit', 'Unit')}</label><select class="in" onchange="A.med(${i},'unit',this.value,1)"><option value="">—</option>${C3_UNITS.map(u => `<option ${m.unit === u ? 'selected' : ''}>${u}</option>`).join('')}</select></div>
      <div class="c3f"><label>${H('For', 'Kitne din')}</label><div class="c3du"><input class="in" value="${esc(dd)}" inputmode="numeric" oninput="A.c3days(${i},this.value,null)"><select class="in" onchange="A.c3days(${i},null,this.value)">${[['day', H('Days', 'Din')], ['week', H('Weeks', 'Hafte')], ['month', H('Months', 'Mahine')]].map(([k, l]) => `<option value="${k}" ${du === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
      <button class="c3x" title="${H('Remove', 'Hatao')}" onclick="A.rmMed(${i})">×</button></div>
      <div class="c3r c3r2"><span></span>
      <div class="c3f"><label>${H('Morning · Noon · Night', 'Subah · Dopahar · Raat')}</label><div class="c3ds">${ds(0, dm)}${ds(1, dn)}${ds(2, dt)}</div></div>
      <div class="c3f"><label>${H('When', 'Kab')}</label><div class="c3seg">${fd}</div></div>
      <div class="c3f"><label>${H('How', 'Kaise')}</label><select class="in" onchange="A.med(${i},'route',this.value==='By mouth'?'':this.value,1)">${C3_USE.map(u => `<option ${(m.route || 'By mouth') === u ? 'selected' : ''}>${u}</option>`).join('')}</select></div>
      <div class="c3f"><label>${H('Qty', 'Kitna')}</label><input class="in" value="${esc(m.qty || '')}" oninput="A.med(${i},'qty',this.value)"></div><span></span></div>
      <div class="c3r c3r3"><span></span>
      <div class="c3f"><label>${H('Note on paper', 'Parchi par note')}</label><input class="in" value="${esc(m.note || '')}" oninput="A.med(${i},'note',this.value)"></div>
      <div class="c3f"><label>${H('Private note', 'Apna note')}</label><input class="in" value="${esc(m.priv || '')}" oninput="A.med(${i},'priv',this.value)"></div><span></span></div></div>`; };
  const sec = (id, label, body) => `<section class="c4s" id="c3s_${id}">${label ? `<div class="c4lab">${label}</div>` : ''}${body}</section>`;
  const tr = (L().treatments || []).filter(t => !/consult|follow|registration|review/i.test(t.n) && Number(t.p) > 0);
  if (!S.charges || S.chargesK !== v.k) { S.charges = []; S.chargesK = v.k; }
  const chOn = S.charges.filter(c => c.on);
  return `<div class="c4">
  <div class="c4strip">
    <button class="c4av" onclick="A.pEditOpen&&A.pEditOpen('${v.pid}')" title="${H('Add or change the photo', 'Photo jodo ya badlo')}">${ph ? `<img src="${ph}" alt="">` : esc(initials(p.name || ''))}<i>📷</i></button>
    <div class="c4who"><button class="link c4name" onclick="A.ppOpen('${v.pid}')">${esc([c3title(p), p.name].filter(Boolean).join(' '))}</button>
      <span class="sm">${esc([p.age ? p.age + ' y' : '', SEX[p.sex] || '', p.uhid, p.phone ? fmtPhone(p.phone) : ''].filter(Boolean).join(' · '))}</span></div>
    <span class="c3chip">${esc(v.tok)} · ${nv > 1 ? H(`Visit ${nv}`, `${nv}vi baar`) : H('New', 'Naya')}</span>
    ${allergy ? `<span class="c3chip r">⚠ ${esc(allergy)}</span>` : `<span class="c3chip ok">${H('No allergy', 'Allergy nahi')}</span>`}
    <span class="sp"></span>
    ${wn ? `<button class="c4next" onclick="A.modal('dqueue')">${H('Next', 'Agla')}: <b>${esc(wn.tok)} ${esc(np.name || '')}</b>${w.length > 1 ? ` · ${H(`${w.length - 1} more`, `${w.length - 1} aur`)}` : ''}</button>` : `<span class="sm">${H('No one waiting', 'Koi nahi ruka')}</span>`}
    ${A.heldMini ? A.heldMini() : ''}<button class="btn2" style="height:40px" onclick="A.doc('${doctor().status === 'out' ? 'in' : 'out'}',15)">${doctor().status === 'out' ? H('I am back', 'Main aa gaya') : H('Step out 15 min', '15 min bahar')}</button>
  </div>
  <div class="c4body">
   <aside class="c4rail">
    <div class="c4blk"><div class="c4lab">${H('Today', 'Aaj')}</div>${kv(H('Visit', 'Visit'), KIND[v.kind] || '')}${kv(H('Says', 'Kaha'), v.prob)}${kv(H('Money due', 'Baaki'), due ? rs(due) : '')}${kv(H('Blood group', 'Blood group'), x.blood)}${kv(H('Conditions', 'Bimari'), (H0.pmh || []).join(', '))}${kv(H('Takes now', 'Abhi le rahe'), H0.drug)}${kv(H('Insurance', 'Insurance'), x.insCo ? x.insCo + (x.insNo ? ' · ' + x.insNo : '') : '')}
      ${A.hqPad ? `<details class="c4hq"><summary>${H('Before-visit answers', 'Visit se pehle ke jawab')}</summary>${A.hqPad(v)}</details>` : ''}</div>
    ${last ? `<div class="c4blk"><div class="c4lab">${H('Last visit', 'Pichhli visit')} · ${dayText(last.date, T())}</div>${rx.slice(0, 2).map(r => `<div class="c4lv">${r !== last ? `<span class="sm">${dayText(r.date, T())}</span>` : ''}<b>${esc(r.finding || '')}</b><span class="sm">${esc((r.meds || []).map(m => m.n).join(' · '))}</span><span><button class="link" onclick="A.copyRx('${r.id}')">${H('Repeat', 'Dobara')}</button> · <button class="link" onclick="A.modal('rxview','${r.id}')">${H('Open', 'Kholo')}</button></span></div>`).join('')}</div>` : ''}
    <div class="c4blk"><div class="c4lab">${H('Files', 'Files')}</div><button class="c4file" onclick="A.ppOpen('${v.pid}')">${H('Prescriptions', 'Parchi')} ${rx.length}</button><button class="c4file" onclick="A.ppOpen('${v.pid}')">${H('Photos · reports', 'Photo · report')}</button></div>
   </aside>
   <main class="c4main">
    <div class="c4tools">${TABS.map(([k, l]) => `<button class="c4tab ${(S.c3tab || 'vit') === k ? 'on' : ''}" onclick="A.c3go('${k}')">${l}</button>`).join('')}<span class="sp"></span>
      ${voiceOn ? `<button class="c4tool ${S.listening ? 'live' : ''}" onclick="A.bolo()">${S.listening ? '■ ' + H('Stop', 'Bas') : MIC2 + ' ' + H('Speak', 'Bolo')}</button>` : ''}
      ${last ? `<button class="c4tool" onclick="A.repeatLast('${v.pid}')">↻ ${H('Repeat last', 'Pichhli dobara')}</button>` : ''}
      ${A.fmOpen ? `<button class="c4tool" onclick="A.fmOpen('${v.pid}')">${H('Forms', 'Forms')}</button>` : ''}
      ${sets.length ? `<select class="c4tool c4sets" onchange="if(this.value){A.loadSet(this.value);this.value=''}"><option value="">${H('Sets', 'Sets')} ▾</option>${[...sets].sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || (b.used || 0) - (a.used || 0)).map(s2 => `<option value="${s2.id}">${s2.fav ? '★ ' : ''}${esc(s2.n)}</option>`).join('')}</select>` : ''}</div>
    ${S.listening || S.voiceBusy ? `<div class="c2live"><b>${S.voiceBusy ? H('Writing it down…', 'Likh raha hoon…') : H('Listening — press Stop when done', 'Sun raha hoon — ho jaaye to Bas dabao')}</b>${S.listening ? `<div class="vbar"><span id="vtime">0:00</span><i><b id="vlevel"></b></i></div><div class="sm vprev" id="vprev"></div>` : ''}</div>` : ''}
    ${S.scribeBy ? `<div class="okbox" style="margin:0 0 12px">${H('Filled from what you said — check every box.', 'Aapke bole se bhara — har box check karein.')}</div>` : ''}
    ${sec('vit', H('Vitals', 'Vitals'), `<div class="c4vts">${tile('temp', H('Temp', 'Bukhar'), '°F')}${tile('pulse', H('Pulse', 'Pulse'), 'bpm')}${tile('bp', 'BP', '')}${tile('wt', H('Weight', 'Wajan'), 'kg')}${tile('spo2', 'SpO₂', '%')}${tile('ht', H('Height', 'Lambai'), 'cm')}${tile('sugar', H('Sugar', 'Sugar'), '')}${tile('rr', H('Breathing', 'Saans'), '/min')}</div>`)}
    ${sec('notes', '', `<div class="c4g2"><div class="c4col">
        ${box('cc', H('Complaints', 'Shikayat'), S.f.rx_cc, 'S.f.rx_cc=this.value', 'cclist')}
        ${box('obs', H('Findings', 'Jaanch mein dekha'), exam.other, 'S.ex.exam.other=this.value', 'obslist')}
        <div class="c4f"><label for="c3_dx">${H('Diagnosis', 'Diagnosis')}</label><div class="c4in"><input class="in" id="c3_dx" value="${esc(S.f.rx_finding || '')}" data-list="dxlist" autocomplete="off" oninput="S.f.rx_finding=this.value;clearTimeout(window._c3dx);window._c3dx=setTimeout(()=>draw(),900)"><button class="c4mic" tabindex="-1" onclick="A.c3mic('dx')">${MIC2}</button></div>
          ${S.icd.length ? `<div class="icdsel">${S.icd.map((x2, i) => `<span class="icd">${esc(x2.c)} · ${esc(x2.n)}<button onclick="S.icd.splice(${i},1);draw()">×</button></span>`).join('')}</div>` : (() => { const m = S.f.rx_finding ? icdFind(S.f.rx_finding).slice(0, 3) : []; return m.length ? `<div class="pp-icd"><span>ICD-10</span>${m.map(x2 => `<button onclick="A.icdAdd('${x2.c}')"><b>${esc(x2.c)}</b> ${esc(x2.n)}</button>`).join('')}</div>` : ''; })()}</div>
      </div><div class="c4col">
        ${box('hx', H('History', 'Purani bimari'), H0.other, 'S.hx.other=this.value', 'hxlist')}
        ${box('inv', H('Investigations', 'Reports'), ex.inv, 'S.ex.inv=this.value')}
        ${box('note', H('Private notes', 'Apne notes'), ex.note, 'S.ex.note=this.value')}
      </div></div>
      ${emrOpenSecs('top')}${emrOpenSecs('mid')}${specBoxes(p)}${specOn('dental') ? toothChart() : ''}${specOn('eye') ? eyeBox() : ''}`)}
    ${sec('meds', '℞ ' + H('Medicines', 'Dawaiyan'), `${MF.child ? `<div class="medflag warn">${H('Child — write the weight in Vitals to check the dose.', 'Bachcha hai — dose check ke liye Vitals mein wajan likho.')}</div>` : ''}${S.meds.map(row).join('')}
       <div class="c4add"><input class="in" id="medq" data-list="medlist" placeholder="+ ${H('Medicine', 'Dawai')}" oninput="if(A.isKnown(this.value))A.addMed(this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault();A.addMed(this.value)}"></div>`)}
    ${sec('tests', H('Tests', 'Jaanch'), `${tests.length ? `<div class="c4picked">${tests.map(t => `<span class="c4pk">${esc(t)}<button onclick="A.togTest('${esc(t).replace(/'/g, "\\'")}')">×</button></span>`).join('')}</div>` : ''}
       <div class="c4add"><input class="in" id="c4test" data-list="testlist" placeholder="+ ${H('Test', 'Jaanch')}" onchange="if(this.value.trim()){A.togTest(this.value.trim())}"></div>`)}
    ${sec('adv', '', `<div class="c4g2"><div class="c4col">${box('adv', H('Advice', 'Salah'), S.f.rx_advice, 'S.f.rx_advice=this.value', 'advlist')}</div><div class="c4col">${box('tx', H('Treatment plan', 'Ilaaj'), ex.tx, 'S.ex.tx=this.value')}</div></div>`)}
    ${sec('fu', H('Next review', 'Dobara aana'), `<div class="c4g3"><div class="c4f"><label>${H('Date', 'Tareekh')}</label><input class="in" type="date" min="${T()}" value="${esc(S.f.rx_follow || '')}" onchange="S.f.rx_follow=this.value;draw()"></div>
        <div class="c4f"><label>${H('Time', 'Samay')}</label><input class="in" type="time" value="${esc(S.f.rx_ftime || '')}" onchange="S.f.rx_ftime=this.value" ${S.f.rx_follow ? '' : 'disabled'}></div>
        ${tr.length ? `<div class="c4f"><label>${H('Done today · to bill', 'Aaj kiya · bill mein')}</label><input class="in" data-list="trlist" placeholder="+ ${H('Procedure', 'Procedure')}" onchange="const t=(window._c4tr||{})[this.value];if(t){A.chgTog(t.n,t.p,t.g)}this.value=''"></div>` : ''}</div>
      ${chOn.length ? `<div class="c4picked">${chOn.map(c => `<span class="c4pk">${esc(c.n)} · ₹${Number(c.p).toLocaleString('en-IN')}<button onclick="A.chgTog('${esc(c.n).replace(/'/g, "\\'")}',${Number(c.p)},${Number(c.g || 0)})">×</button></span>`).join('')}</div>` : ''}`)}
    ${(() => { const cl = allergyClash(allergy, S.meds.filter(m => m.n.trim())); return cl && cl.hits.length ? `<div class="c2chk bad" role="status">⚠ <b>${H('Check', 'Dekh lo')}:</b> ${esc(cl.hits.join(', '))} — ${H('allergic to', 'allergy hai')} ${esc(allergy)}.</div>` : ''; })()}
    <datalist id="medlist">${medOpts(C)}</datalist><datalist id="dxlist">${C.dx.map(d => `<option value="${esc(d)}">`).join('')}</datalist>
    <datalist id="testlist">${[...new Set([...C.tests, ...past('tests').flatMap(t => t.split(',').map(y => y.trim()))])].filter(Boolean).map(t => `<option value="${esc(t)}">`).join('')}</datalist>
    <datalist id="advlist">${[...new Set([...C.advice, ...past('advice')])].map(a => `<option value="${esc(a)}">`).join('')}</datalist>
    <datalist id="cclist">${past('cc').map(a => `<option value="${esc(a)}">`).join('')}</datalist><datalist id="obslist"></datalist>
    <datalist id="hxlist">${PMH.map(a => `<option value="${esc(a)}">`).join('')}</datalist>
  <div class="c4end">${U ? `<span class="c3undo">${H(`${esc(U.name)} finished`, `${esc(U.name)} ho gaya`)} · <button class="link" onclick="A.c3undo()">${H('Undo', 'Wapas')}</button></span>` : ''}
    <button class="c4txt" onclick="A.modal('rxprev','${v.k}')">${H('Preview', 'Dekho')}</button><button class="c4txt" onclick="A.saveTemplate()">${H('Save as set', 'Set banao')}</button>${A.holdBtn ? A.holdBtn(v).replace('class="btn2"', 'class="c4txt"').replace('Hold — back after test', H('Hold · back after test', 'Rok do · test ke baad')) : ''}
    <span class="sp"></span>
    <button class="btn2 c4print" onclick="A.finish(false,true)">${H('Finish · print', 'Ho gaya · print')}</button>
    <button class="btn c3fin" onclick="A.finish(${wn ? 'true' : 'false'})">${wn ? H(`Finish · call ${esc(wn.tok)}`, `Ho gaya · ${esc(wn.tok)} bulao`) : H('Finish · WhatsApp', 'Ho gaya · WhatsApp')} <kbd class="kw">F10</kbd></button></div>
    <datalist id="trlist">${tr.map(t => `<option value="${esc(t.n)} · ₹${Number(t.p).toLocaleString('en-IN')}">`).join('')}</datalist>
   </main>
  </div>
  </div>`;
}
// procedures picked from the "Done today" box: value text → treatment
Object.defineProperty(window, '_c4tr', { configurable: true, get() { const o = {}; for (const t of (L().treatments || [])) o[`${t.n} · ₹${Number(t.p).toLocaleString('en-IN')}`] = { n: t.n, p: Number(t.p), g: Number(t.gst || t.g || 0) }; return o; } });
if (!document.getElementById('c4-css')) { const st = document.createElement('style'); st.id = 'c4-css'; st.textContent = `
.c4{padding:18px 26px 40px}
.c4strip{display:flex;align-items:center;gap:14px;background:#fff;border:1px solid var(--line);border-radius:18px;padding:12px 18px;margin-bottom:16px;flex-wrap:wrap}
.c4av{width:48px;height:48px;border-radius:50%;border:0;background:#F1E6CF;color:#6B4F12;font:600 17px inherit;display:grid;place-items:center;position:relative;cursor:pointer;padding:0;overflow:visible;flex:none}
.c4av img{width:100%;height:100%;border-radius:50%;object-fit:cover}.c4av i{position:absolute;right:-3px;bottom:-3px;width:19px;height:19px;border-radius:50%;background:#fff;border:1px solid var(--line);font-size:10px;font-style:normal;display:grid;place-items:center}
.c4who{display:flex;flex-direction:column;min-width:0}.c4name{font:600 25px/1.15 var(--serif,Georgia),serif;color:var(--ink,#1F2430);text-align:left;text-decoration:none}.c4who .sm{white-space:nowrap}
.c4strip .sp{flex:1}.c4next{border:0;background:none;color:#4B5060;font-size:14px;cursor:pointer}.c4next b{color:var(--ink,#1F2430)}
.c4body{display:grid;grid-template-columns:270px minmax(0,1fr);gap:16px;align-items:start}
.c4rail{position:sticky;top:8px;background:#fff;border:1px solid var(--line);border-radius:18px;padding:16px 18px}
.c4blk{padding:12px 0;border-top:1px solid var(--line)}.c4blk:first-child{border:0;padding-top:0}.c4blk:last-child{padding-bottom:0}
.c4lab{font-size:13px;font-weight:600;color:#6B7080;margin-bottom:8px}
.c4kv{display:flex;justify-content:space-between;gap:12px;font-size:14px;padding:3px 0}.c4kv span{color:#6B7080}.c4kv b{text-align:right;font-weight:600}
.c4hq{margin-top:6px}.c4hq summary{cursor:pointer;color:var(--a);font-weight:600;font-size:14px}
.c4lv{display:flex;flex-direction:column;gap:3px;font-size:14px}.c4lv+.c4lv{margin-top:10px;padding-top:10px;border-top:1px dashed var(--line)}.c4lv .link{font-weight:600}
.c4file{display:inline-flex;margin:0 6px 6px 0;height:32px;align-items:center;padding:0 12px;border-radius:9px;border:1px solid var(--line);background:#fff;font-weight:500;font-size:13.5px;cursor:pointer}
.c4main{background:#fff;border:1px solid var(--line);border-radius:18px;overflow:visible}
.c4tools{display:flex;align-items:center;gap:6px;padding:10px 14px;border-bottom:1px solid var(--line);background:#FDFBF7;position:sticky;top:0;z-index:5;border-radius:18px 18px 0 0;flex-wrap:wrap}
.c4tab{height:34px;padding:0 14px;border-radius:10px;border:0;background:none;font-weight:500;font-size:14.5px;color:#3A4150;cursor:pointer}.c4tab.on{background:#F1E6CF;color:#5B4510;font-weight:600}
.c4tools .sp{flex:1}.c4tool{height:34px;padding:0 12px;border-radius:10px;border:1px solid var(--line);background:#fff;font-weight:500;font-size:14px;display:inline-flex;align-items:center;gap:6px;cursor:pointer;color:#1F2430}.c4tool svg{width:16px;height:16px}.c4tool.live{background:#FDF1E7;color:#9A4A12}.c4sets{appearance:auto}
.c4s{padding:16px 22px;border-bottom:1px solid #F3EEE4;scroll-margin-top:64px}.c4s:last-of-type{border-bottom:0}
.c4vts{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:8px}
.c4vt{border:1.5px solid var(--line);border-radius:12px;padding:6px 10px;background:#fff}.c4vt label{display:block;font-size:11.5px;color:#6B7080;font-weight:500}
.c4vt span{display:flex;align-items:baseline;gap:3px}.c4vt input{border:0;background:none;font:600 16px inherit;width:100%;padding:1px 0;outline:none;font-variant-numeric:tabular-nums}.c4vt.e input{font-weight:400}.c4vt i{font-style:normal;color:#9AA0AA;font-size:11.5px}
.c4vt.bad{border-color:#E5A69B;background:#FDF3F1}.c4vt.bad input{color:#A3321F}.c4vt:focus-within{border-color:var(--a)}
.c4g2{display:grid;grid-template-columns:1fr 1fr;gap:16px}.c4col{display:flex;flex-direction:column;gap:14px}.c4g3{display:grid;grid-template-columns:1fr 1fr 1.4fr;gap:16px}
.c4f label{display:block;font-size:13px;font-weight:600;color:#4B5060;margin-bottom:6px}
.c4in{display:flex;align-items:center;border:1.5px solid var(--line);border-radius:12px;background:#fff}.c4in:focus-within{border-color:var(--a);box-shadow:0 0 0 3px rgb(139 106 31/.12)}.c4in .in{border:0!important;box-shadow:none!important;background:transparent!important;flex:1;min-width:0;height:44px}
.c4mic{border:0;background:none;color:var(--a);padding:0 10px;cursor:pointer;display:flex;opacity:0;transition:opacity .15s}.c4mic svg{width:17px;height:17px}.c4in:focus-within .c4mic,.c4in:hover .c4mic{opacity:1}
.c4m{border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin-bottom:10px;background:#FCFAF6}.c4m.clash{border-color:#E5A69B;background:#FDF3F1}.c4m .c3f label{font-size:11px;letter-spacing:.03em;text-transform:uppercase;color:#8A8F99}
.c4add .in{border:1.5px dashed #D9C79F;height:44px}
.c4picked{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px}.c4pk{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 6px 0 12px;border-radius:99px;background:#F1E6CF;color:#5B4510;font-weight:500;font-size:14px}.c4pk button{border:0;background:none;color:#8A6A2A;font-size:16px;cursor:pointer;padding:0 4px}
.c4end{display:flex;align-items:center;gap:6px;padding:16px 22px;border-top:1px solid var(--line);flex-wrap:wrap}.c4end .sp{flex:1} /* 30 Nov 2026: no fixed bar (Alok) — actions sit at the end; F10 finishes from anywhere */
.c4txt{height:40px;padding:0 12px;border:0;background:none;color:#3A4150;font-weight:500;font-size:14.5px;cursor:pointer;border-radius:10px}.c4txt:hover{background:#F6F1E8}
.c4print{height:48px}
@media (max-width:1279px){.c4body{grid-template-columns:1fr}.c4rail{position:static}.c4vts{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media (max-width:860px){.c4g2,.c4g3{grid-template-columns:1fr}}
`; document.head.appendChild(st); }
if (!document.getElementById('c3-css')) { const st = document.createElement('style'); st.id = 'c3-css'; st.textContent = `
.c3top{display:flex;align-items:center;gap:12px;margin-bottom:12px}.c3top .sp{flex:1}
.c3next{display:flex;align-items:center;gap:10px;padding:6px 14px 6px 6px;border-radius:12px;background:#fff;border:1px solid var(--line);cursor:pointer;text-align:left}
.c3next .tk{width:46px;height:38px;border-radius:9px;background:#F6F2EA;display:grid;place-items:center;font-weight:700;color:var(--a)}.c3next b{display:block}.c3next .sm{display:block}
.c3{display:grid;grid-template-columns:290px minmax(0,1fr);gap:16px;align-items:start;padding-bottom:84px}
.c3pt{position:sticky;top:8px;padding:18px;display:grid;gap:14px}
.c3ph{width:124px;height:124px;border-radius:16px;margin:0 auto;background:#EEF0F3;display:grid;place-items:center;overflow:hidden;position:relative;cursor:pointer}
.c3ph img{width:100%;height:100%;object-fit:cover}.c3ph img.pic{width:78%;height:78%;object-fit:contain}.c3ph span{font:600 38px Georgia;color:#8A8F99}.c3ph em{position:absolute;right:4px;bottom:4px;font-style:normal;background:#fff;border:1px solid var(--line);border-radius:7px;padding:2px 7px;font-size:11px;font-weight:600;color:var(--a)}
.c3who h1{font:600 24px Georgia;margin:2px 0;overflow-wrap:anywhere}.c3who h1 .h1link{text-align:left}.c3who .lab,.c3last .lab{font-size:11.5px;font-weight:700;letter-spacing:.04em;color:#8A8F99;text-transform:uppercase}
.c3al{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}.c3chip{display:inline-flex;align-items:center;min-height:26px;padding:2px 10px;border-radius:8px;font-size:12.5px;font-weight:600;background:#F1ECE1;color:#5B5140}.c3chip.r,.c3chip.no{background:#FBE9E7;color:#A3321F}.c3chip.ok{background:#E6F2EA;color:#1D6B43}.c3chip.lo{background:#FBF0DC;color:#8A5A0B}
.c3kv{display:grid;grid-template-columns:1fr 1fr;gap:10px 12px;border-top:1px solid var(--line);padding-top:12px}.c3kv b{display:block;font-size:13.5px}.c3kv .sm{display:block}
.c3hq{border-top:1px solid var(--line);padding-top:10px}.c3hq summary{cursor:pointer;font-weight:600;font-size:13px}
.c3last{border-top:1px solid var(--line);padding-top:12px;display:grid;gap:8px}.c3lv b{display:block;font-size:13px}.c3lv .sm{display:block}
.c3tabs{display:flex;gap:4px;align-items:center;padding:6px;background:#fff;border:1px solid var(--line);border-radius:12px;margin-bottom:12px;position:sticky;top:0;z-index:5}
.c3tabs>button:not(.btn3){height:34px;padding:0 12px;white-space:nowrap;border-radius:8px;border:0;background:none;font-weight:600;font-size:13.5px;color:#4B5060;cursor:pointer}.c3tabs>button.on{background:var(--a);color:#fff}.c3tabs .sp{flex:1}.c3sets{width:auto;height:36px;padding:0 10px;font-size:13px}.c3tabs .btn3{white-space:nowrap}
.c3c{padding:16px 20px;margin-bottom:12px;scroll-margin-top:64px}.c3h{display:flex;gap:12px;align-items:center;margin-bottom:14px}.c3h b{display:block;font-size:15.5px}.c3h .sm{display:block}
.c3i{width:34px;height:34px;border-radius:9px;background:#F6EFDF;color:var(--a);display:grid;place-items:center;font-size:16px;flex:none}
.c3vts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.c3vt{border:1px solid var(--line);border-radius:11px;padding:8px 12px;background:#FCFAF6}.c3vt label{font-size:12px;color:#6B7080;font-weight:600;display:block}
.c3vt span{display:flex;align-items:baseline;gap:4px}.c3vt input{border:0;background:none;font:700 18px inherit;width:100%;padding:2px 0;outline:none;font-variant-numeric:tabular-nums}.c3vt.e input{font-weight:400}.c3vt i{font-style:normal;color:#9AA0AA;font-size:12px}
.c3vt.bad{border-color:#E5A69B;background:#FDF3F1}.c3vt.bad input{color:#A3321F}
.c3g2{display:grid;grid-template-columns:1fr 1fr;gap:12px 16px}.c3f label{display:block;font-size:12.5px;font-weight:600;color:#4B5060;margin-bottom:5px}
.c3in{display:flex;align-items:center;border:1px solid var(--line);border-radius:9px;background:#fff}.c3in .in{border:0;box-shadow:none}.c3mic{border:0;background:none;color:var(--a);padding:0 10px;cursor:pointer;display:flex}.c3mic svg{width:18px;height:18px}
.c3m{border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin-bottom:10px;background:#FCFAF6}.c3m.clash{border-color:#E5A69B;background:#FDF3F1}
.c3m .c3f label{font-size:11px;letter-spacing:.03em;text-transform:uppercase;color:#8A8F99}
.c3r{display:grid;gap:10px 12px;align-items:start}.c3r+.c3r{margin-top:10px}.c3r1{grid-template-columns:26px minmax(0,2.4fr) minmax(0,1fr) minmax(0,1fr) minmax(0,1.5fr) 22px}.c3r2{grid-template-columns:26px auto minmax(250px,2fr) minmax(150px,1.3fr) minmax(0,1fr) 22px}.c3r3{grid-template-columns:26px 1fr 1fr 22px}
.c3sub{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:5px}.c3sub:empty{display:none}.c3n{margin-top:22px}
.c3n{width:26px;height:26px;border-radius:7px;background:#F6EFDF;color:var(--a);display:grid;place-items:center;font-weight:700;font-size:13px;margin-bottom:6px}
.c3stk{height:20px;font-size:11px;white-space:nowrap;display:inline-flex;align-items:center;padding:0 8px;border-radius:999px}
.c3du{display:flex;gap:6px}.c3du .in:first-child{width:56px;flex:none}
.c3ds{display:flex;gap:4px}.c3d{width:34px;height:38px;border:1px solid var(--line);border-radius:8px;text-align:center;font-weight:700;font-size:15px;background:#fff}
.c3seg{display:flex;border:1px solid var(--line);border-radius:9px;overflow:hidden;background:#fff}.c3seg button{flex:1;border:0;background:none;padding:0 10px;height:38px;font-size:12.5px;white-space:nowrap;font-weight:600;color:#4B5060;cursor:pointer;line-height:1.1}.c3seg button.on{background:#F6EFDF;color:var(--a)}
.c3x{border:0;background:none;font-size:18px;color:#9AA0AA;cursor:pointer;height:38px;margin-top:20px}
.c3add .in{border:1.5px dashed #C9B48A;height:44px;text-align:center}
.c3fu{display:grid;grid-template-columns:2fr 1fr;gap:16px}
.c3bar{position:fixed;left:268px;right:0;bottom:0;height:72px;background:#fff;border-top:1px solid var(--line);display:flex;align-items:center;gap:10px;padding:0 24px;z-index:20}.c3bar .sp{flex:1}
.c3fin{height:48px;font-size:15px}
body:has(.c3bar) .tcbtn{bottom:92px!important}body:has(.c3bar) #w7help{bottom:88px!important} /* never cover Finish */.c3undo{background:#16213A;color:#fff;border-radius:10px;padding:9px 14px;font-weight:600;font-size:13.5px}.c3undo .link{color:#E9C46A;text-decoration:underline}
@media (max-width:1279px){.c3{grid-template-columns:1fr}.c3pt{position:static;grid-template-columns:auto 1fr;align-items:start}.c3ph{width:84px;height:84px;margin:0}.c3m1{grid-template-columns:26px 1fr 1fr 1fr;}.c3m2{grid-template-columns:26px 1fr 1fr}.c3vts{grid-template-columns:repeat(4,1fr)}}
`; document.head.appendChild(st); }

function pad(v) {
  const p = patient(v.pid) || {}; const vt = v.vitals || {}; const sets = mySets(); const C = cat();
  const last = rxOf(v.pid)[0]; const tests = String(S.f.rx_tests || '').split(',').map(x => x.trim()).filter(Boolean);
  const dxq = String(S.f.rx_finding || '').toLowerCase(); const dxs = C.dx.filter(d => !dxq || d.toLowerCase().includes(dxq)).slice(0, 8);
  return `<div class="card rxpad">
    <div class="pad rxhead"><div><div class="nm" style="font-size:22px">${esc(p.name)}</div><div class="sm">${[p.age ? p.age + ' y' : '', SEX[p.sex] || '', visitsOf(v.pid).length > 1 ? `visit ${visitsOf(v.pid).length}` : 'first visit', p.uhid].filter(Boolean).map(esc).join(' · ')}</div></div>
      ${p.allergies ? `<span class="tag bad">Allergy: ${esc(p.allergies)}</span>` : ''}</div>
    <div class="pad" style="padding-top:12px">
      ${isOpen('vit') ? '' : `<div class="vstrip" onclick="A.exOpen('vit')" title="Tap to see or change all vitals" style="cursor:pointer">${Object.keys(VLAB).map(k => { const x = { ...vt, ...((S.ex || {}).vit || {}) }; return `<div><span>${VLAB[k][0]}</span><b>${esc(x[k] || '—')}${x[k] && VLAB[k][1] ? ' ' + VLAB[k][1] : ''}</b></div>`; }).join('')}</div>`}
      ${v.prob ? `<div class="says">Patient says: "${esc(v.prob)}"</div>` : ''}
      <div class="scribe ${S.listening ? 'live' : ''}" ${L().lic && !L().lic.mods.includes('voice') ? 'style="display:none"' : ''}>
        <button class="mic big" onclick="A.bolo()" title="Speak">${S.listening ? '<i class="stop"></i>' : '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>'}</button>
        <div class="g"><b>${S.voiceBusy ? 'Writing down what was said…' : S.listening ? 'Recording — speak the whole consult' : 'Speak the prescription'}</b>${S.listening ? `<div class="vbar"><span id="vtime">0:00</span><i><b id="vlevel"></b></i></div><div class="sm vprev" id="vprev">Listening… speak normally — pauses are fine.</div>` : ''}
          <div class="sm">${S.listening ? 'Press ■ when done.' : `Explain to the patient or dictate, Hindi or English — pauses are fine, it keeps recording till you press ■. It fills complaints, diagnosis, medicines with dose and days, tests, advice and the follow-up. ${L().ai ? 'AI reads it — normal talk with the patient works.' : 'Built-in reader: works best when you say it like a prescription. Add the AI key in Prescription setup to make it understand normal talk.'}`}</div>
          <textarea class="in dict" id="f_rx_dict" rows="${S.f.rx_dict ? 3 : 1}" placeholder="…or type your notes here, the same way you would say them" oninput="A.field('rx_dict',this.value)">${esc(S.f.rx_dict || '')}</textarea>
          <div class="scribebar"><span class="sm">${(L().voice || {}).task === 'transcribe' ? 'English' : 'Hindi / Hinglish / English'} · on this computer</span>
            <span class="sp"></span>${S.scribeBy ? `<span class="hint">${S.scribeBy === 'ai' ? '✓ Filled by AI — check it' : '✓ Filled — check it'}</span>` : ''}<button class="btn" id="scribebtn" ${S.f.rx_dict ? '' : 'disabled'} onclick="A.scribe()">Make prescription</button></div></div></div>

      ${emrBar(v)}${emrOpenSecs('top')}
      ${hxBox(p)}
      <div class="rxsec"><label>Complaints <span class="sm">what the patient has, since when</span></label>${inp('rx_cc', v.prob ? v.prob : 'e.g. Itchy rash on arms since 2 weeks', 'autocomplete="off"')}</div>
      <div class="rxsec"><label>Diagnosis ${S.icd.length ? '' : '<span class="sm">tap an ICD-10 code below to add it</span>'}</label>${inp('rx_finding', last ? 'Last time: ' + (last.finding || '') : 'Type or tap below', 'list="dxlist" autocomplete="off"')}
        ${S.icd.length ? `<div class="icdsel">${S.icd.map((x, i) => `<span class="icd">${esc(x.c)} · ${esc(x.n)}<button onclick="S.icd.splice(${i},1);A.set('screen','desk')">×</button></span>`).join('')}</div>` : ''}
        <div class="tapchips">${dxs.map(d => `<button onclick="A.field('rx_finding','${esc(d).replace(/'/g, "\\'")}',true)">${esc(d)}</button>`).join('')}</div>
        ${(() => { const m = icdFind(S.f.rx_finding || S.f.rx_cc || '').filter(x => !S.icd.some(y => y.c === x.c)); return m.length ? `<div class="tapchips icdchips">${m.map(x => `<button onclick="A.icdAdd('${x.c}')"><b>${esc(x.c)}</b> ${esc(x.n)}</button>`).join('')}</div>` : ''; })()}</div>

      ${emrOpenSecs('mid')}
      <div class="rxsec"><label>℞ Medicines <span class="sm">${S.meds.length ? S.meds.length + ' added' : ''}</span></label>
        <div class="tapchips">${last ? `<button class="hl" onclick="A.repeatLast('${v.pid}')">↻ Repeat last time</button>` : ''}${[...sets].sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || (b.used || 0) - (a.used || 0)).slice(0, 8).map(s => `<button onclick="A.loadSet('${s.id}')">${s.fav ? '★ ' : ''}${s.full ? '▤ ' : ''}${esc(s.n)}</button>`).join('')}${sets.length > 8 ? `<select class="in rxsel" style="width:auto" onchange="if(this.value)A.loadSet(this.value)"><option value="">All templates (${sets.length})…</option>${sets.map(s => `<option value="${s.id}">${esc(s.n)}</option>`).join('')}</select>` : ''}</div>
        <div class="medrows">${S.meds.map((m, i) => `<div class="medrow"><input class="in mname" id="m_n_${i}" value="${esc(m.n)}" data-list="medlist" oninput="A.med(${i},'n',this.value)">
          ${sel('m_d_' + i, m.dose || '', DOSES, `A.med(${i},'dose',this.value,1)`, 'Dose')}${sel('m_f_' + i, m.food || '', ['after food', 'before food'], `A.med(${i},'food',this.value,1)`, 'Food')}${sel('m_y_' + i, m.days || '', DAYS, `A.med(${i},'days',this.value,1)`, 'Days')}
          
          <button class="link rm" onclick="A.rmMed(${i})" title="Remove">×</button><div class="medsub">${sel('m_r_' + i, m.route || '', ROUTES, `A.med(${i},'route',this.value,1)`, 'By mouth')}<input class="in mnote" id="m_o_${i}" value="${esc(m.note || '')}" placeholder="Note for patient (e.g. khaali pet, 30 min pehle)" oninput="A.med(${i},'note',this.value)"></div>${!m.dose && !m.days && m.how ? `<div class="sm medhow">${esc(m.how)}</div>` : ''}${genOf(m) ? `<div class="sm medhow">Generic: ${esc(genOf(m))}</div>` : ''}</div>`).join('')}
          <input class="in" id="medq" data-list="medlist" placeholder="＋ Add a medicine (type 3 letters)" oninput="if(A.isKnown(this.value))A.addMed(this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault();A.addMed(this.value)}"></div>
        <datalist id="medlist">${medOpts(C)}</datalist><datalist id="dxlist">${C.dx.map(d => `<option value="${esc(d)}">`).join('')}</datalist></div>

      ${specOn('dental') ? toothChart() : ''}${specOn('eye') ? eyeBox() : ''}${specBoxes(p)}
      <div class="rxsec"><label>Tests</label><div class="tapchips">${[...new Set([...tests, ...C.tests.slice(0, 12)])].map(t => `<button class="${tests.includes(t) ? 'on' : ''}" onclick="A.togTest('${esc(t).replace(/'/g, "\\'")}')">${esc(t)}</button>`).join('')}</div>
        ${inp('rx_tests', 'Other tests, comma between')}</div>

      <div class="grid" style="grid-template-columns:1fr 1fr;gap:16px">
        <div class="rxsec"><label>Advice (printed)</label><div class="tapchips">${C.advice.slice(0, 8).map(a => `<button onclick="A.addAdvice('${esc(a).replace(/'/g, "\\'")}')">${esc(a)}</button>`).join('')}</div>${area('rx_advice', 'e.g. Tel na lagayein. Shampoo 5 minute rakhein.')}</div>
        <div class="rxsec"><label>Come back</label>${chips('rx_follow', [[addDays(T(), 3), '3 days'], [addDays(T(), 7), '7 days'], [addDays(T(), 14), '14 days'], [addDays(T(), 30), '1 month'], ['', 'Not needed']])}${S.f.rx_follow ? `<div class="hint" style="margin-top:6px">${dayLong(S.f.rx_follow)} · WhatsApp reminder that morning</div>` : ''}</div></div>
    </div>
    <div class="foot"><span class="hint" style="margin-right:auto">Goes on WhatsApp too</span><button class="btn2" onclick="A.saveTemplate()" title="Save this whole pad to load in one tap">Save as template</button><button class="btn2" onclick="A.modal('rxprev','${v.k}')">Preview pad</button><button class="btn" onclick="A.finish(false)">Finish · save <kbd class="kw">F10</kbd></button></div>
  </div>`;
}
/** Gynae and Cardio on the classic pad: a folding box each (open by themselves for a gynae / heart doctor). */
/** Doctor master › Doctor's screen switches for this doctor (on unless the owner switched it off). */
const scr = k => ((L().docScreen || {})[(doctor() || {}).id] || {})[k] !== false;
function specBoxes(p) { if (!scr('spec')) return ''; const O = S.po || (S.po = {}); const out = [];
  const fold = (k, title, sum, body) => `<div class="rxsec hxbox ${O[k] ? 'open' : ''}"><button class="hxh" onclick="A.padOpen('${k}',${O[k] ? 0 : 1})"><b>${title}</b><span class="sm">${sum}</span><i>${O[k] ? '−' : '＋'}</i></button>${O[k] ? `<div style="padding:0 14px">${body()}</div>` : ''}</div>`;
  if (isGynaeDoc() && p.sex !== 'M' && !(p.age && +p.age < 12)) { const c = obCalc(S.ob || {}); out.push(fold('ob', H('Pregnancy / Gynae', 'Garbh / Gynae'), esc([c.ga, c.edd && 'EDD ' + dayLong(c.edd), ['g', 'p', 'l', 'a'].filter(k => (S.ob || {})[k]).map(k => k.toUpperCase() + S.ob[k]).join(' ')].filter(Boolean).join(' · ')) || H('tap to add LMP, EDD, ANC', 'LMP, EDD, ANC ke liye dabao'), gynaeBox)); }
  const cd = S.cardio || {}; if (isCardioDoc()) out.push(fold('cardio', H('Heart (Cardio)', 'Dil (Cardio)'), esc([cd.nyha && 'NYHA ' + cd.nyha, cd.ef && 'EF ' + cd.ef + '%', cd.ecg && 'ECG: ' + ecgNames(cd.ecg)].filter(Boolean).join(' · ')) || H('tap to add ECG, echo, risk', 'ECG, echo, risk ke liye dabao'), cardioBox));
  return out.join(''); }

/* ---------- v9 one-sheet consult (kept, not the default — Alok preferred the earlier pad on 21 Nov 2026): read, tap "next". Everything else waits behind "＋ jodo" and shows as a line once filled ---------- */
const MIC = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
const nm = v => esc((patient(v.pid) || {}).name || '');
SCREENS.desk9 = () => {
  const cab = inCabin(); const w = waiting().filter(v => v.status === 'waiting'); const d = doctor();
  if (cab) startRx(cab);
  A.primary = cab ? () => A.finish(true) : (w.length ? () => A.callIn() : null);
  const top = `<div class="dtop"><span class="sp"></span>
    <button class="dq" onclick="A.modal('dqueue')">${w.length ? `${w.length} ${H('waiting', 'ruke hain')} · ${H('next', 'agla')} <b>${nm(w[0])}</b>` : H('No one waiting', 'Koi nahi ruka')}<i>▾</i></button>
    <button class="lnk" onclick="A.doc('${d.status === 'out' ? 'in' : 'out'}',15)">${d.status === 'out' ? H('I am back', 'Main wapas aa gaya') : H('Step out 15 min', 'Thodi der bahar')}</button></div>`;
  const emptySheet = `<div class="dsheet empty9"><h2>${H('Cabin is empty', 'Cabin khaali hai')}</h2>
    ${w.length ? `<button class="btn big" onclick="A.callIn()">${H('Call next', 'Agla patient bulao')} · ${esc(w[0].tok)} ${nm(w[0])} →</button>
      ${w.length > 1 ? `<div class="dqlist">${w.slice(1, 6).map(v => `<button onclick="A.callIn('${v.k}')"><b>${esc(v.tok)}</b>${nm(v)}<span>${waitMin(v)} min</span></button>`).join('')}</div>` : ''}`
    : `<div class="hint">${H('Reception gives a token and the patient appears here.', 'Reception token dete hi patient yahan aa jaayega.')}</div>`}</div>`;
  return [H('Doctor desk', 'Patient'), '', `<div class="desk9">${top}${cab ? pad9(cab, w) : emptySheet}</div>`];
};
MODALS.dqueue = () => { const w = waiting().filter(v => v.status === 'waiting');
  return `<div class="mbox" style="width:440px"><div class="pad"><b style="font-size:20px">${H('Waiting', 'Ruke hue patient')}</b><div class="hint">${H('Tap a name to call them in', 'Kisi ko pehle bulana ho to naam dabao')}</div></div>
    <div class="dqlist" style="padding:0 18px 8px;max-height:58vh;overflow:auto">${w.map(v => `<button onclick="A.modal(null);A.callIn('${v.k}')"><b>${esc(v.tok)}</b>${nm(v)}<span>${KIND[v.kind] ? KIND[v.kind] + ' · ' : ''}${waitMin(v)} min${['later', 'none'].includes(payState(v).s) ? ' · ' + H('not paid', 'paise baaki') : ''}</span></button>`).join('') || `<div class="hint">${H('No one is waiting.', 'Abhi koi nahi ruka.')}</div>`}</div>
    <div class="foot"><button class="btn2" onclick="A.modal(null)">${H('Close', 'Band karo')}</button></div></div>`; };
MODALS.dochist = pid => `<div class="mbox" style="width:560px"><div class="pad"><b style="font-size:20px">${esc((patient(pid) || {}).name || '')}</b><div class="hint">${H('Earlier prescriptions and reports', 'Purane parche aur report')}</div></div><div style="padding:0 18px">${history(pid)}</div><div class="foot"><button class="btn2" onclick="A.modal(null)">${H('Close', 'Band karo')}</button></div></div>`;

function hxInit(p) { if (!S.hx) { const h = (p.x || {}).hx || {}; S.hx = { pmh: [...(h.pmh || [])], other: h.other || '', psh: h.psh || '', drug: h.drug || '', family: h.family || '', mens: { ...(h.mens || {}) }, pers: { ...(h.pers || {}) }, allergies: p.allergies || '' }; } return S.hx; }
const po = () => S.po || (S.po = {});
/** One written line on the paper; tap it to change. */
const line = (k, label, text) => `<div class="ln x" onclick="A.padOpen('${k}')"><span class="k">${label}</span><span class="t">${text}</span></div>`;
/** An open part of the sheet, with a quiet "done" to fold it back into a line. */
const part = (k, label, body) => `<div class="lnx" id="px_${k}"><div class="lh"><span class="k">${label}</span><button class="lnk" onclick="A.padOpen('${k}',0)">${H('Done', 'Ho gaya')}</button></div>${body}</div>`;
function pad9(v, w) {
  const p = patient(v.pid) || {}; const vt = { ...(v.vitals || {}), ...((S.ex || {}).vit || {}) }; const sets = mySets(); const C = cat();
  const last = rxOf(v.pid)[0]; const labs = (L().labs || []).filter(x => x.pid === v.pid); const H0 = hxInit(p); const O = po();
  const tests = String(S.f.rx_tests || '').split(',').map(x => x.trim()).filter(Boolean); const nv = visitsOf(v.pid).length;
  const vit = [['bp', 'BP'], ['temp', 'Temp'], ['spo2', 'SpO₂'], ['sugar', 'Sugar'], ['wt', 'Wt']].filter(([k]) => vt[k]).slice(0, 3).map(([k, l]) => `${l} <b>${esc(vt[k])}</b>`);
  const ess = [v.prob ? `“${esc(v.prob)}”` : '', ...vit, H0.allergies ? `${H('Allergy', 'Allergy')} <b class="alg9">${esc(H0.allergies)}</b>` : ''].filter(Boolean).join(' · ');
  const voiceOn = !(L().lic && !L().lic.mods.includes('voice')) && scr('voice');
  const hxN = H0.pmh.length + ['other', 'psh', 'drug', 'family'].filter(k => H0[k]).length;
  const extra = [
    ['cc', H('Complaint', 'Shikayat'), !!S.f.rx_cc, () => esc(S.f.rx_cc), () => inp('rx_cc', v.prob || H('What, since when', 'Kya takleef, kab se'), 'autocomplete="off"')],
    ['tests', H('Tests', 'Jaanch'), tests.length > 0, () => esc(tests.join(', ')), () => `<div class="tapchips">${[...new Set([...tests, ...C.tests.slice(0, 12)])].map(t => `<button class="${tests.includes(t) ? 'on' : ''}" onclick="A.togTest('${esc(t).replace(/'/g, "\\'")}')">${esc(t)}</button>`).join('')}</div>${inp('rx_tests', H('Other tests, comma between', 'Aur jaanch, comma lagake'))}`],
    ['advice', H('Advice', 'Salah'), !!S.f.rx_advice, () => esc(S.f.rx_advice), () => `<div class="tapchips">${C.advice.slice(0, 8).map(a => `<button onclick="A.addAdvice('${esc(a).replace(/'/g, "\\'")}')">${esc(a)}</button>`).join('')}</div>${area('rx_advice', 'e.g. Tel na lagayein. Shampoo 5 minute rakhein.')}`],
    ...(isGynaeDoc() && p.sex !== 'M' && !(p.age && +p.age < 12) ? [['ob', H('Pregnancy / Gynae', 'Garbh / Gynae'), obFilled(S.ob), () => esc((() => { const c = obCalc(S.ob); return [c.ga && c.ga, c.edd && 'EDD ' + dayLong(c.edd), ['g', 'p', 'l', 'a'].filter(k => S.ob[k]).map(k => k.toUpperCase() + S.ob[k]).join(' '), S.ob.fhs && 'FHS ' + S.ob.fhs].filter(Boolean).join(' · ') || H('noted', 'likha hai'); })()), () => gynaeBox()]] : []),
    ...(isCardioDoc() ? [['cardio', H('Heart', 'Dil (Cardio)'), cardioFilled(S.cardio), () => esc([S.cardio.nyha && 'NYHA ' + S.cardio.nyha, S.cardio.ef && 'EF ' + S.cardio.ef + '%', S.cardio.ecg && 'ECG: ' + ecgNames(S.cardio.ecg)].filter(Boolean).join(' · ') || H('noted', 'likha hai')), () => cardioBox()]] : []),
    ['hx', H('History', 'History'), hxN > 0, () => esc([...H0.pmh, H0.other, H0.psh, H0.drug].filter(Boolean).join(' · ')), () => hxBox(p)],
  ];
  const medLine = (m, i) => String(S.medEdit) === String(i)
    ? `<div class="medrow open"><span class="n">${i + 1}.</span><input class="in mname" id="m_n_${i}" value="${esc(m.n)}" data-list="medlist" oninput="A.med(${i},'n',this.value)">
        ${sel('m_d_' + i, m.dose || '', DOSES, `A.med(${i},'dose',this.value,1)`, H('Dose', 'Kitni baar'))}${sel('m_f_' + i, m.food || '', ['after food', 'before food'], `A.med(${i},'food',this.value,1)`, H('Food', 'Khana'))}${sel('m_y_' + i, m.days || '', DAYS, `A.med(${i},'days',this.value,1)`, H('Days', 'Kitne din'))}
        <div class="medsub">${sel('m_r_' + i, m.route || '', ROUTES, `A.med(${i},'route',this.value,1)`, H('By mouth', 'Khaane wali'))}<input class="in mnote" id="m_o_${i}" value="${esc(m.note || '')}" placeholder="${H('Note for patient', 'Patient ke liye note')} (e.g. khaali pet)" oninput="A.med(${i},'note',this.value)">
          <button class="lnk" onclick="A.rmMed(${i})">${H('Remove', 'Hatao')}</button><button class="lnk ok" onclick="A.set('medEdit','')">${H('Done', 'Theek hai')}</button></div>${genOf(m) ? `<div class="sm medhow">Generic: ${esc(genOf(m))}</div>` : ''}</div>`
    : `<div class="ln med" onclick="A.set('medEdit','${i}')"><span class="n">${i + 1}.</span><span class="t">${esc(m.n)} <small>${howOf(m) ? '— ' + esc([howOf(m), m.route, m.note].filter(Boolean).join(' · ')) : `— <u>${H('tap to set dose', 'dose chuno')}</u>`}</small></span></div>`;
  const live = S.listening || S.voiceBusy;
  const fol = [[addDays(T(), 3), H('3 days', '3 din')], [addDays(T(), 7), H('1 week', '1 hafte')], [addDays(T(), 14), H('2 weeks', '2 hafte')], [addDays(T(), 30), H('1 month', '1 mahine')], ['', H('No', 'Nahi')]];
  return `<div class="dsheet">
    <div class="who"><span class="tk">${esc(v.tok)}</span><h2>${esc(p.name || '')}</h2><span class="age">${[p.age ? p.age : '', SEX[p.sex] || ''].filter(Boolean).map(esc).join(' · ')}</span></div>
    ${ess ? `<div class="ess">${ess}</div>` : ''}
    <div class="last">${last ? `${H('Last time', 'Pichhli baar')} ${dayText(last.date, T())}: ${esc([last.finding, (last.meds || []).slice(0, 3).map(m => m.n).join(', ')].filter(Boolean).join(' — '))}<button onclick="A.repeatLast('${v.pid}')">${H('Same again', 'Wahi dobara')} →</button>` : (nv > 1 ? H('Came before', 'Pehle aa chuke hain') : H('First visit', 'Pehli baar aaye hain'))}
      <span class="sp"></span><button class="q" onclick="A.modal('dochist','${v.pid}')">${H('Earlier', 'Purane parche')}${labs.length ? ` · ${labs.length} ${H('report', 'report')}` : ''}</button></div>
    ${emrOpenSecs('top')}
    <div class="rx"><span class="sym">℞</span>
      <div class="ln dx"><span class="k">${H('Diagnosis', 'Diagnosis')}</span><input class="in bare" id="f_rx_finding" value="${esc(S.f.rx_finding || '')}" placeholder="${last && last.finding ? H('Last time: ', 'Pichhli baar: ') + esc(last.finding) : H('Type or speak', 'Likho ya bolo')}" data-list="dxlist" autocomplete="off" oninput="A.field('rx_finding',this.value)"></div>
      ${S.icd.length ? `<div class="icdsel">${S.icd.map((x, i) => `<span class="icd">${esc(x.c)} · ${esc(x.n)}<button onclick="S.icd.splice(${i},1);A.set('screen','desk')">×</button></span>`).join('')}</div>` : ''}
      ${(() => { const m = S.icd.length ? [] : icdFind(S.f.rx_finding || '').slice(0, 3); return m.length ? `<div class="icd9"><span>ICD-10</span>${m.map(x => `<button onclick="A.icdAdd('${x.c}')"><b>${esc(x.c)}</b> ${esc(x.n)}</button>`).join('')}</div>` : ''; })()}
      <div class="medrows">${S.meds.map(medLine).join('')}</div>
      <div class="addln">${voiceOn ? `<button class="mic5 ${S.listening ? 'live' : ''}" onclick="A.bolo()" title="${H('Speak', 'Bolo')}">${S.listening ? '<i class="stop"></i>' : MIC}</button>` : ''}
        ${live ? `<div class="g"><b>${S.voiceBusy ? H('Writing it down…', 'Likh raha hoon…') : H('Listening — speak the whole consult, press ■ when done', 'Sun raha hoon — poora consult bolo, ho jaaye to ■ dabao')}</b>${S.listening ? `<div class="vbar"><span id="vtime">0:00</span><i><b id="vlevel"></b></i></div><div class="sm vprev" id="vprev"></div>` : ''}</div>`
        : `<input class="in bare" id="medq" data-list="medlist" autocomplete="off" placeholder="${voiceOn ? H('Type a medicine… or press the mic and speak the whole prescription', 'Dawai likho… ya mic dabake poora parcha bolo') : H('Type a medicine (3 letters)', 'Dawai likho (3 akshar)')}" oninput="if(A.isKnown(this.value))A.addMed(this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault();A.addLine(this.value)}">`}
        ${sets.length ? `<select class="in tpl" onchange="if(this.value)A.loadSet(this.value)"><option value="">${H('Template', 'Template')}…</option>${[...sets].sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || (b.used || 0) - (a.used || 0)).map(s => `<option value="${s.id}">${s.fav ? '★ ' : ''}${esc(s.n)}</option>`).join('')}</select>` : ''}</div>
      ${S.scribeBy ? `<div class="hint filled">✓ ${H('Filled from what you said — check once', 'Aapki baat se bhar diya — ek baar dekh lo')}</div>` : ''}
      <datalist id="medlist">${medOpts(C)}</datalist><datalist id="dxlist">${C.dx.map(d => `<option value="${esc(d)}">`).join('')}</datalist>
      ${specOn('dental') ? toothChart() : ''}${specOn('eye') ? eyeBox() : ''}
      ${extra.map(([k, l, has, txt, ed]) => k === 'hx' ? (O[k] || has ? ed() : '') : O[k] ? part(k, l, ed()) : has ? line(k, l, txt()) : '').join('')}
      ${emrOpenSecs('mid')}
      <div class="jodo emrbar"><span class="k">＋ ${H('Add', 'jodo')}</span>${extra.filter(([k, , has]) => !O[k] && !has).map(([k, l]) => `<button onclick="A.padOpen('${k}')">${l}</button>`).join('')}${emrChips()}</div>
      <div class="when"><span>${H('Come back', 'Dobara aana')}:</span>${chips('rx_follow', fol)}${S.f.rx_follow ? `<span class="hint">${dayLong(S.f.rx_follow)}</span>` : ''}</div>
    </div>
    <div class="end"><button class="lnk" onclick="A.saveTemplate()">${H('Save as template', 'Template bana lo')}</button><button class="lnk" onclick="A.modal('rxprev','${v.k}')">${H('See pad', 'Parcha dekho')}</button><button class="lnk" onclick="A.finish(false,true)">${H('Print', 'Print')}</button>
      <button class="btn big" onclick="A.finish(true)">${w.length ? H('Done · Next patient', 'Ho gaya · Agla patient') + ' →' : H('Done · save', 'Ho gaya · save')}</button></div>
  </div>`;
}

/** Tabs on top of the consult: the prescription, the patient's earlier prescriptions, reports & photos. */
function consTabs(v) { const rx = rxOf(v.pid); const labs = (L().labs || []).filter(x => x.pid === v.pid); const t = S.dTab || 'rx';
  const tabs = [['rx', H('Prescription', 'Parchi')], ['hist', `${H('Earlier prescriptions', 'Purane parche')}${rx.length ? ' · ' + rx.length : ''}`], ['labs', `${H('Reports & photos', 'Reports')}${labs.length ? ' · ' + labs.length : ''}`]];
  return `<div class="tabs ctabs">${tabs.map(([k, l]) => `<button class="${t === k ? 'on' : ''}" onclick="A.set('dTab','${k}')">${l}</button>`).join('')}</div>
    ${t === 'hist' ? histAll(v.pid) : t === 'labs' ? labCard(v.pid, 50) : pad(v)}`; }
function histAll(pid) { const r = rxOf(pid);
  return r.length ? `<div class="grid" style="gap:10px">${r.map(x => `<div class="card pad"><div style="display:flex;justify-content:space-between;gap:10px"><b>${dayText(x.date, T())}</b><span><button class="link" onclick="A.modal('rxview','${x.id}')">${H('Open', 'Kholo')}</button> · <button class="link" onclick="A.copyRx('${x.id}');A.set('dTab','rx')">${H('Use again', 'Wahi dobara')}</button></span></div>${x.cc ? `<div class="sm">${esc(x.cc)}</div>` : ''}<div style="margin-top:2px">${esc(x.finding || '')}</div><div class="sm">${esc((x.meds || []).map(m => m.n + (m.how ? ' (' + m.how + ')' : '')).join(' · '))}</div>${x.advice ? `<div class="sm">${H('Advice', 'Salah')}: ${esc(x.advice)}</div>` : ''}</div>`).join('')}</div>`
    : `<div class="card pad sm">${H('First visit — nothing before.', 'Pehli baar aaye hain — pehle ka kuch nahi.')}</div>`; }
function history(pid) {
  const r = rxOf(pid).slice(0, 4);
  return `<div class="grid panel"><div class="sec" style="margin-bottom:0">Before</div>
    ${r.length ? r.map(x => `<div class="card pad"><div style="display:flex;justify-content:space-between"><b>${dayText(x.date, T())}</b><span><button class="link" style="font-size:13px" onclick="A.modal('rxview','${x.id}')">Open</button> · <button class="link" style="font-size:13px" onclick="A.copyRx('${x.id}')">Copy</button></span></div><div style="margin-top:2px">${esc(x.finding || '')}</div><div class="sm">${esc((x.meds || []).map(m => m.n).join(' · '))}</div></div>`).join('') : '<div class="card pad sm">First visit — nothing before.</div>'}
    ${labCard(pid)}</div>`;
}
/** Lab reports and photos of this patient (uploaded at reception or sent on WhatsApp). */
function labCard(pid, n = 4) { const rs0 = (L().labs || []).filter(x => x.pid === pid).slice(0, n);
  return `<div class="card pad"><div style="display:flex;justify-content:space-between"><b>Reports & photos</b><button class="link" style="font-size:13px" onclick="A.modal('labadd','${pid}')">＋ Add</button></div>
    ${rs0.length ? rs0.map(x => `<div class="labrow" onclick="A.modal('labview','${x.id}')"><b>${esc(x.name)}</b><span class="sm">${dayText(x.date, T())}${x.files ? ' · ' + x.files + ' file' + (x.files > 1 ? 's' : '') : ''}</span>${x.values && x.values.length ? `<div class="sm">${esc(x.values.slice(0, 2).map(v => v[0] + ' ' + v[1]).join(' · '))}</div>` : ''}</div>`).join('') : '<div class="sm" style="margin-top:4px">None yet. Reception or the nurse can add a report or photo.</div>'}</div>`; }
const finishData = () => ({ ...emrData(inCabin()), cc: S.f.rx_cc || (inCabin() || {}).prob || '', icd: S.icd || [], ...(S.hx ? { hx: S.hx, allergies: S.hx.allergies } : {}), finding: S.f.rx_finding || '', meds: S.meds.filter(m => m.n.trim()).map(m => ({ n: m.n, how: howOf(m), ...(m.brand ? { brand: m.brand } : {}), ...(genOf(m) ? { gen: genOf(m) } : {}), ...(m.route ? { route: m.route } : {}), ...(m.note ? { note: m.note } : {}), ...(m.why ? { why: m.why } : {}), ...(m.priv ? { priv: m.priv } : {}), ...(m.st ? { st: m.st } : {}), ...(m.unit ? { unit: m.unit } : {}), ...(m.qty ? { qty: m.qty } : {}) })), advice: S.f.rx_advice || '', tests: String(S.f.rx_tests || '').split(',').map(x => x.trim()).filter(Boolean), follow: S.f.rx_follow || null, ...(S.f.rx_follow && S.f.rx_ftime ? { followAt: S.f.rx_ftime } : {}), ...(S.teeth && Object.keys(S.teeth).length ? { teeth: S.teeth } : {}), ...(S.eye && Object.keys(S.eye).length ? { eye: S.eye } : {}), ...(obFilled(S.ob) ? { ob: { ...S.ob, ...(obCalc(S.ob).edd ? { edd: obCalc(S.ob).edd } : {}) } } : {}), ...(cardioFilled(S.cardio) ? { cardio: S.cardio } : {}) });
Object.assign(A, {
  med(i, k, v, redraw) { S.meds[i][k] = v; if (redraw) draw(); },
  rmMed(i) { S.meds.splice(i, 1); S.medEdit = ''; draw(); },
  /** Open (or fold back) a part of the sheet: complaint, tests, advice, history. */
  padOpen(k, on = 1) { po()[k] = !!on; if (k === 'hx') S.hxOpen = !!on; draw(); },
  /** One box for both: a medicine name adds a line; a long sentence fills the whole sheet like speaking does. */
  addLine(v) { v = String(v || '').trim(); if (!v) return; if (!A.isKnown(v) && v.split(/\s+/).length >= 4) { const b = $('#medq'); if (b) b.value = ''; S.f.rx_dict = v; A.scribe(); } else A.addMed(v); },
  isKnown(v) { return knownMeds().some(m => m.n.toLowerCase() === String(v).trim().toLowerCase()); },
  addMed(v) { v = String(v || '').trim(); if (!v) return; const box = $('#medq'); if (box) box.value = ''; const k = knownMeds().find(m => m.n.toLowerCase() === v.toLowerCase());
    // approved C2.2: a brand ("dolo 650") becomes the medicine — never dropped; already on the pad → say so
    const br = k ? null : ((L().catalog || {}).brands || []).find(([re]) => new RegExp(re, 'i').test(v));
    if (br) { const k2 = knownMeds().find(m => m.n.toLowerCase() === br[1].toLowerCase()); const dupI = S.meds.findIndex(m => m.n.toLowerCase() === br[1].toLowerCase());
      if (dupI >= 0) { toast(H(`${br[2]} = ${br[1]}. Already on the prescription.`, `${br[2]} = ${br[1]}. Parchi mein pehle se hai.`)); draw(); return; }
      S.meds.push({ n: br[1], how: (k2 && k2.how) || '', brand: br[2] }); toast(H(`${br[2]} = ${br[1]} — added.`, `${br[2]} = ${br[1]} — jod diya.`)); S.medEdit = (k2 && k2.how) ? '' : String(S.meds.length - 1); draw(); setTimeout(() => { const x = $('#medq'); if (x) { x.value = ''; x.focus(); } }); return; }
    S.meds.push(k ? { n: k.n, how: k.how || '', brand: k.brand } : { n: v.toUpperCase(), how: '' }); S.medEdit = (k && k.how) ? '' : String(S.meds.length - 1); draw(); setTimeout(() => { const x = $('#medq'); if (x) { x.value = ''; x.focus(); } }); },
  loadSet(id) { const s = (L().sets || []).find(x => x.id === id); if (!s) return; S.medEdit = ''; S.meds = [...S.meds, ...s.meds.map(m => ({ ...m }))];
    if (s.full) { if (s.cc && !S.f.rx_cc) S.f.rx_cc = s.cc; if (s.finding && !S.f.rx_finding) S.f.rx_finding = s.finding; for (const x of s.icd || []) if (!S.icd.some(y => y.c === x.c)) S.icd.push(x);
      if (s.tests && s.tests.length) S.f.rx_tests = [...new Set([...String(S.f.rx_tests || '').split(',').map(x => x.trim()).filter(Boolean), ...s.tests])].join(', '); if (s.advice && !S.f.rx_advice) S.f.rx_advice = s.advice;
      if (S.ex) { Object.assign(S.ex.exam, s.exam || {}); Object.assign(S.ex.neuro, s.neuro || {}); if (s.inv && !S.ex.inv) S.ex.inv = s.inv; if (s.tx && !S.ex.tx) S.ex.tx = s.tx; }
      if (s.follow && !S.f.rx_follow) S.f.rx_follow = addDays(T(), s.follow); }
    draw(); },
  /** Save the whole pad (complaints, diagnosis + ICD, medicines, tests, advice) as a template to load in one tap next time. */
  async saveTemplate() { const n = prompt('Template name (e.g. "Acne — moderate")', S.f.rx_finding || ''); if (!n) return; const d = finishData();
    const sets = [...(L().sets || []), { id: Math.random().toString(36).slice(2, 8), n: n.trim(), used: 0, full: true, cc: d.cc, finding: d.finding, icd: d.icd, meds: d.meds, tests: d.tests || [], advice: d.advice, exam: d.exam, neuro: d.neuro, inv: d.inv, tx: d.tx, follow: S.f.rx_follow ? Math.round((new Date(S.f.rx_follow) - new Date(T())) / 864e5) : 0, fav: confirm('Show this template first (★ favourite)?') }];
    await A.run('v8_sets', { sets }, `Template "${n.trim()}" saved.`); },
  icdAdd(c) { const x = (cat().icd || []).find(y => y[0] === c); if (x && !S.icd.some(y => y.c === c)) S.icd.push({ c: x[0], n: x[1] }); if (!S.f.rx_finding && x) S.f.rx_finding = x[1]; draw(); },
  hxTog(k) { const H = S.hx; const i = H.pmh.indexOf(k); if (i >= 0) H.pmh.splice(i, 1); else H.pmh.push(k); draw(); },
  /** 0.9.40: repeat any older prescription (not only the last) — fills today's pad; allergy and clash checks run again there. */
  rxRepeat(id) { const r = (L().rx || []).find(x => x.id === id); if (!r) return; S.medEdit = ''; S.meds = (r.meds || []).map(m => ({ ...m })); if (!S.f.rx_finding) S.f.rx_finding = r.finding || ''; if (!S.f.rx_advice) S.f.rx_advice = r.advice || ''; A.modal && A.modal(null); go('desk'); toast(H('Put on today\'s pad. Change anything before you finish.', 'Aaj ki parchi par daal diya. Finish se pehle badal sakte hain.')); },
  repeatLast(pid) { const r = rxOf(pid)[0]; if (r) { S.medEdit = ''; S.meds = (r.meds || []).map(m => ({ ...m })); if (!S.f.rx_finding) S.f.rx_finding = r.finding || ''; if (!S.f.rx_advice) S.f.rx_advice = r.advice || ''; draw(); } },
  copyRx(id) { const r = (L().rx || []).find(x => x.id === id); if (r) { S.medEdit = ''; S.modal = null; S.meds = (r.meds || []).map(m => ({ ...m })); S.f.rx_finding = r.finding || ''; S.f.rx_advice = r.advice || ''; draw(); } },
  async callIn(k) { const r = await A.run('v8_start', k ? { key: k } : {}); if (r) { toast(H('Called in.', 'Bula liya.')); if (S.screen === 'dwait') A.go('desk'); } },
  chgTog(n, p, g) { const C = S.charges || (S.charges = []); const i = C.findIndex(c => c.n === n); if (i >= 0) C[i].on = !C[i].on; else C.push({ n, p, g, on: true }); draw(); },
  async finish(next, print) {
    const cab = inCabin(); if (!cab) return;
    const fd = finishData(); const bad = medFlags(patient(cab.pid) || {}, hxInit(patient(cab.pid) || {}), S.meds, { ...(cab.vitals || {}) }).hits.filter(n => !(fd.meds.find(m => m.n === n) || {}).why);
    if (bad.length) { toast(H(`${bad.join(', ')}: allergy clash — remove it or write why.`, `${bad.join(', ')}: allergy — hatao ya kyun likho.`), true); S.medEdit = String(S.meds.findIndex(m => m.n === bad[0])); draw(); return; }
    const r = await A.run('v8_finish', { key: cab.k, rx: fd, charges: (S.charges || []).filter(c => c.on) }, H('Saved. Prescription locked. Bill is ready at reception.', 'Save ho gaya. Parchi lock. Bill reception par taiyaar.'));
    if (!r) return; const cl = o => JSON.parse(JSON.stringify(o || null));
    S.undo = { at: Date.now(), rx: r.rx, key: cab.k, name: (patient(cab.pid) || {}).name || cab.tok, meds: cl(S.meds), f: cl(Object.fromEntries(Object.entries(S.f).filter(([k]) => k.startsWith('rx_')))), ex: cl(S.ex), hx: cl(S.hx), icd: cl(S.icd), charges: cl(S.charges) };
    setTimeout(() => { if (S.undo && Date.now() - S.undo.at >= 119000) { S.undo = null; draw(); } }, 120000);
    S.rxFor = null; S.lastRx = r.rx; S.charges = null;
    if (print) { await A.printRx(r.rx); draw(); return; }
    if (next && waiting().some(v => v.status === 'waiting')) await A.run('v8_start', {});
    else S.modal = ['rxview', r.rx]; draw();
  },
  /* 0.9.42 consult v3 */
  c3go(k) { S.c3tab = k; const el = document.getElementById('c3s_' + k); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); document.querySelectorAll('.c3tabs>button:not(.btn3)').forEach((b, i) => b.classList.toggle('on', ['vit', 'notes', 'tests', 'meds', 'fu'][i] === k)); },
  c3dose(i, j, val) { const m = S.meds[i]; if (!m) return; const d = /^\d-\d-\d$/.test(m.dose || '') ? m.dose.split('-') : ['0', '0', '0']; d[j] = String(val).replace(/[^0-9½]/g, '').slice(0, 1) || '0'; m.dose = d.join('-') === '0-0-0' ? '' : d.join('-'); },
  c3days(i, n, u) { const m = S.meds[i]; if (!m) return; const cur = String(m.days || '').match(/^(\d+)\s*(day|week|month)/i); const num = n !== null ? String(n).replace(/\D/g, '') : (cur ? cur[1] : ''); const unit = u || (cur ? cur[2].toLowerCase() : 'day');
    m.days = num ? `${num} ${unit}${num === '1' ? '' : 's'}` : ''; },
  c3mic(key) { const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) { toast(H('Speaking into a box needs Chrome or Edge.', 'Box mein bolne ke liye Chrome ya Edge chahiye.'), true); return; }
    const set = { cc: t => S.f.rx_cc = t, hx: t => (S.hx || (S.hx = {})).other = t, obs: t => ((S.ex || {}).exam || (S.ex.exam = {})).other = t, inv: t => S.ex.inv = t, dx: t => S.f.rx_finding = t, tx: t => S.ex.tx = t, note: t => S.ex.note = t, adv: t => S.f.rx_advice = t }[key]; if (!set) return;
    const box = document.getElementById('c3_' + key); const r = new SR(); r.lang = curLang() === 'en' ? 'en-IN' : 'hi-IN'; r.interimResults = false;
    if (box) box.placeholder = H('Listening…', 'Sun raha hoon…');
    r.onresult = e => { const t = Array.from(e.results).map(x => x[0].transcript).join(' ').trim(); const old = box ? box.value : ''; const nv = (old ? old.replace(/[.\s]*$/, '. ') : '') + t; set(nv); if (box) box.value = nv; };
    r.onerror = () => toast(H('Could not hear — try again.', 'Suna nahi — dobara bolein.'), true); r.onend = () => { if (box) box.placeholder = ''; }; r.start(); },
  async c3undo() { const U = S.undo; if (!U) return; const r = await A.run('v8_unfinish', { rx: U.rx }, H(`${U.name} is back on your desk.`, `${U.name} wapas aapke desk par.`)); if (!r) return;
    S.rxFor = U.key; S.meds = U.meds || []; Object.assign(S.f, U.f || {}); S.ex = U.ex; S.hx = U.hx; S.icd = U.icd || []; S.charges = U.charges; S.undo = null; S.modal = null; draw(); },
  toothSet(n, k, v) { const T0 = S.teeth || (S.teeth = {}); if (k === 'x') delete T0[n]; else { T0[n] = T0[n] || {}; T0[n][k] = T0[n][k] === v ? '' : v; if (!T0[n].f && !T0[n].t) delete T0[n]; } draw(); },
  lensTog(x) { const E = S.eye || (S.eye = {}); const a = (E.lens || '').split(', ').filter(Boolean); const i = a.indexOf(x); if (i >= 0) a.splice(i, 1); else a.push(x); E.lens = a.join(', '); draw(); },
  togTest(t) { const a = String(S.f.rx_tests || '').split(',').map(x => x.trim()).filter(Boolean); const i = a.indexOf(t); if (i >= 0) a.splice(i, 1); else a.push(t); S.f.rx_tests = a.join(', '); draw(); },
  addAdvice(a) { const cur = String(S.f.rx_advice || ''); if (!cur.includes(a)) S.f.rx_advice = (cur ? cur.replace(/[.\s]*$/, '. ') : '') + a + '.'; draw(); },
  /** Send the spoken/typed notes to the clinic server; it fills the pad (AI when on, else the rule reader). */
  async scribe() { const t = String(S.f.rx_dict || '').trim(); if (!t) return; const b = $('#scribebtn'); b && b.classList.add('busy');
    try { const r = await api.post({ sid: api.sid, action: 'scribe', text: t, doc: api.docOf && api.docOf() }); if (!r.ok) throw new Error(r.error || 'Could not read.');
      const d = r.draft; if (d.finding) S.f.rx_finding = d.finding; if (d.cc && !S.f.rx_cc) S.f.rx_cc = d.cc;
      for (const m of d.meds) { const i = S.meds.findIndex(x => x.n.toLowerCase() === m.n.toLowerCase()); const row = { n: m.n, dose: m.dose, food: m.food, days: m.days, how: m.how }; if (i >= 0) S.meds[i] = row; else S.meds.push(row); }
      if (d.tests.length) S.f.rx_tests = [...new Set([...String(S.f.rx_tests || '').split(',').map(x => x.trim()).filter(Boolean), ...d.tests])].join(', ');
      if (d.advice) S.f.rx_advice = (S.f.rx_advice ? S.f.rx_advice + ' ' : '') + d.advice;
      if (d.followDays) S.f.rx_follow = addDays(T(), d.followDays);
      S.scribeBy = d.by; toast(d.meds.length ? H(`Filled ${d.meds.length} medicine${d.meds.length > 1 ? 's' : ''}. Check, then press Done.`, `${d.meds.length} dawai bhar di. Dekh lo, phir Ho gaya dabao.`) : H('Filled what was understood. Add medicines below.', 'Jo samjha woh bhar diya. Dawai neeche likho.'));
    } catch (e) { toast(e.message, true); } b && b.classList.remove('busy'); draw(); },
  useDict(k) { S.f[k] = (k === 'rx_advice' && S.f[k] ? S.f[k] + ' ' : '') + S.dict; S.dict = ''; draw(); },
  /** Mic button: record the whole consult (pauses don't stop it) → Whisper on the clinic server → the reader fills the pad. */
  // approved C9 (28 Nov): ask once per patient "did the patient agree to recording?" before the mic starts
  async bolo() { if (S.voiceBusy) return;
    if (!S.listening) { const vk = (inCabin() || {}).k || S.pid || 'x'; if (S.voiceOkFor !== vk) { if (!confirm(H('Did the patient agree to this consult being recorded?\n\nOK = Yes, they agreed · Cancel = No, I will type', 'Kya patient ne recording ki ijaazat di?\n\nOK = Haan · Cancel = Nahi, main likhunga'))) return; S.voiceOkFor = vk; } }
    if (voice.rec.on) { S.listening = false; S.voiceBusy = true; draw(); const vs = L().voice || {};
      try { const r = await voice.stop({ model: vs.model || 'small', task: vs.task || 'translate' });
        S.f.rx_dict = [String(S.f.rx_dict || '').trim(), r.text].filter(Boolean).join(' '); S.voiceBusy = false; draw(); if (r.text) await A.scribe(); else toast('No words were heard. Speak closer to the microphone.', true); }
      catch (e) { S.voiceBusy = false; if (e.preview) { S.f.rx_dict = [String(S.f.rx_dict || '').trim(), e.preview].filter(Boolean).join(' '); toast(e.message + ' Used the live captions instead.', true); draw(); A.scribe(); } else { toast(e.message, true); draw(); } }
      return; }
    try { await voice.start(() => { const t = document.getElementById('vtime'); if (t) { const s0 = voice.rec.secs(); t.textContent = `${Math.floor(s0 / 60)}:${String(s0 % 60).padStart(2, '0')}`; }
        const lv = document.getElementById('vlevel'); if (lv) lv.style.width = Math.min(100, Math.round(voice.rec.level() * 220)) + '%';
        const pv = document.getElementById('vprev'); if (pv) pv.textContent = voice.rec.preview || 'Listening… speak normally — pauses are fine.'; });
      S.listening = true; S.scribeBy = ''; draw(); }
    catch (e) { toast(e.name === 'NotAllowedError' ? 'Allow the microphone for this page (icon in the address bar), then press the mic again.' : e.message, true); }
  },
});

/** Glasses prescription table (printed on the pad, or alone for the optician). */
export function eyeTable(E) { const c = k => esc(E[k] || '—');
  return `<div style="margin-top:10px"><b>Eye</b><table style="width:100%;border-collapse:collapse;margin-top:4px;font-size:13px"><tr>${['', 'Vision', 'Near', 'SPH', 'CYL', 'AXIS', 'ADD', 'IOP'].map(h => `<th style="text-align:left;border-bottom:1px solid #ccc;padding:3px 6px">${h}</th>`).join('')}</tr>
    ${['r', 'l'].map(s => `<tr><td style="padding:3px 6px"><b>${s === 'r' ? 'Right' : 'Left'}</b></td>${['va', 'nv', 'sph', 'cyl', 'axis', 'add', 'iop'].map(k => `<td style="padding:3px 6px">${c(s + '_' + k)}</td>`).join('')}</tr>`).join('')}</table>${E.lens ? `<div style="margin-top:4px">Glasses: ${esc(E.lens)}</div>` : ''}</div>`; }
/* Prescription pad (preview before finishing, or a saved one) */
export function padHtml(p, r, vitals = {}, forPrint = false) {
  const L0 = L(); const d = doctor(); const vt = vitLine({ ...(vitals || {}), ...(r.vitals || {}) });
  const head = forPrint ? headHtml() : `<div style="display:flex;justify-content:space-between;border-bottom:2px solid #111;padding-bottom:10px"><div><b style="font-size:18px">${esc(d.name)}</b><div class="sm">${esc(d.deg || '')}${d.reg ? ' · Reg. ' + esc(d.reg) : ''}</div></div><div style="text-align:right"><b>${esc(L0.name)}</b><div class="sm">${esc(L0.address || '')}${L0.phone ? ' · ' + esc(L0.phone) : ''}</div></div></div>`;
  return `<div class="paper">${head}
    <div style="display:flex;justify-content:space-between;margin:10px 0" class="sm"><span>${esc(p.name)} · ${p.age ? p.age + ' y' : ''} ${esc(p.sex || '')} · ${esc(p.uhid || '')}</span><span>${dayLong(r.date || T())}</span></div>${vt ? `<div class="sm" style="margin:-4px 0 8px">${vt}</div>` : ''}
    ${r.cc ? `<div><b>Complaints:</b> ${esc(r.cc)}</div>` : ''}${r.hx && (r.hx.pmh || []).length ? `<div class="sm">History: ${esc(r.hx.pmh.join(', '))}${r.hx.drug ? ' · on ' + esc(r.hx.drug) : ''}</div>` : ''}${hxPrint(r.hx)}
    ${examPrint(r)}${r.finding ? `<div style="margin-top:6px"><b>Diagnosis:</b> ${esc(r.finding)}${(r.icd || []).length ? ` <span class="sm" style="display:inline">(ICD-10: ${r.icd.map(x => esc(x.c)).join(', ')})</span>` : ''}</div>` : ''}<div style="font-size:26px;font-family:Georgia;margin:8px 0">℞</div>
    ${(r.meds || []).map((m, i) => `<div style="margin-bottom:8px">${i + 1}. <b>${esc(m.n)}</b>${m.brand ? ` (${esc(m.brand)})` : ''}${m.gen ? `<div style="padding-left:16px;font-size:.9em;color:#555">${esc(m.gen)}</div>` : ''}<div style="padding-left:16px">${esc([m.how, m.route].filter(Boolean).join(' · '))}${m.note ? ` <i>(${esc(m.note)})</i>` : ''}</div></div>`).join('') || '<div class="sm">No medicines.</div>'}
    ${r.teeth && Object.keys(r.teeth).length ? `<div style="margin-top:8px"><b>Teeth:</b> ${Object.entries(r.teeth).map(([n, v]) => `${n} ${esc([v.f, v.t].filter(Boolean).join(' → '))}`).join(' · ')}</div>` : ''}
    ${r.eye && Object.keys(r.eye).length ? eyeTable(r.eye) : ''}${obPrint(r.ob)}${cardioPrint(r.cardio)}
    ${(r.tests || []).length ? `<div style="margin-top:8px"><b>Tests:</b> ${esc(r.tests.join(', '))}</div>` : ''}
    ${r.advice ? `<div style="margin-top:8px"><b>Advice:</b> ${esc(r.advice)}</div>` : ''}${r.follow ? `<div style="margin-top:6px"><b>Come again:</b> ${dayLong(r.follow)}${r.followAt ? ', ' + esc(r.followAt) : ''}</div>` : ''}
    <div style="text-align:right;margin-top:${d.sign ? 10 : 28}px" class="sm">${d.sign ? `<img src="${d.sign}" style="height:46px;max-width:180px;object-fit:contain;display:block;margin-left:auto">` : ''}<b>${esc(d.name)}</b>${d.profile ? `<div>${esc(d.profile.split('\n')[0])}</div>` : ''}${d.reg ? `<div>Reg. ${esc(d.reg)}</div>` : ''}</div></div>`;
}
MODALS.rxprev = k => { const v = (L().visits || []).find(x => x.k === k); const p = patient(v.pid) || {};
  return `<div class="mbox" style="width:580px">${padHtml(p, { ...finishData(), date: T() }, v.vitals)}<div class="foot"><button class="btn2" onclick="A.modal(null)">Back to edit</button><button class="btn" onclick="A.modal(null);A.finish(false)">Finish · save</button></div></div>`; };
MODALS.rxview = id => { const r = (L().rx || []).find(x => x.id === id); if (!r) return ''; const p = patient(r.pid) || {};
  const ban = r.newer ? `<div class="medflag warn" style="margin:12px 16px 0">${H('Corrected — this is the old one.', 'Sudhaari gayi — ye purani hai.')} <button class="link" onclick="A.modal('rxview','${r.newer}')">${H('Open the new version', 'Nayi dekho')}</button></div>`
    : r.ver ? `<div class="okbox" style="margin:12px 16px 0">${H('Version', 'Version')} ${r.ver} · ${H('corrected', 'sudhaari')}: ${esc(r.why || '')} · <button class="link" onclick="A.modal('rxview','${r.was}')">${H('see the earlier one', 'pehle wali dekho')}</button></div>` : '';
  return `<div class="mbox" style="width:580px">${ban}${padHtml(p, r, r.vitals)}<div class="foot"><button class="btn2" onclick="A.modal(null)">Close</button>${me().role === 'doctor' && !r.newer ? `<button class="btn2" onclick="S.rxfix=null;A.modal('rxfix','${id}')">${H('Correct', 'Sudhaaro')}</button>` : ''}${r.eye && Object.keys(r.eye).length ? `<button class="btn2" onclick="A.printGlasses('${id}')">Glasses prescription</button>` : ''}<button class="btn" onclick="A.printRx('${id}')">Print</button></div></div>`; };
/* 0.9.29: a saved prescription is never edited quietly — "Correct" saves version 2 with the reason; the first stays readable. */
MODALS.rxfix = id => { const r = (L().rx || []).find(x => x.id === id); if (!r) return ''; const F = S.rxfix && S.rxfix.id === id ? S.rxfix : (S.rxfix = { id, why: '', note: '', finding: r.finding || '', advice: r.advice || '', meds: (r.meds || []).map(m => ({ ...m })) });
  const WHY = [H('Wrong dose', 'Galat dose'), H('Wrong medicine', 'Galat dawai'), H('Wrong days', 'Galat din'), H('Spelling', 'Spelling'), H('Other', 'Aur kuch')];
  return `<div class="mbox" style="width:620px"><div class="pad" style="border-bottom:1px solid var(--line)"><b style="font-size:18px">${H('Correct prescription', 'Parchi sudhaaro')} · ${esc((patient(r.pid) || {}).name || '')}</b><div class="sm">${dayLong(r.date)} · ${H('version', 'version')} ${r.ver || 1}</div></div>
  <div class="pad" style="display:grid;gap:12px"><div class="note">${H('The first paper stays readable. The patient sees the corrected one, marked with the time and your name.', 'Pehli parchi bhi rahegi. Patient ko sudhaari hui dikhegi, time aur naam ke saath.')}</div>
   <div class="fld"><label>${H('What is wrong? *', 'Kya galat hai? *')}</label><div class="tapchips">${WHY.map(w => `<button class="${F.why === w ? 'on' : ''}" onclick="S.rxfix.why='${w}';A.modal('rxfix','${id}')">${w}</button>`).join('')}</div></div>
   <div class="fld"><label>${H('Diagnosis', 'Diagnosis')}</label><input class="in" value="${esc(F.finding)}" oninput="S.rxfix.finding=this.value"></div>
   <div class="fld"><label>${H('Medicines', 'Dawaiyan')}</label>${F.meds.map((m, i) => `<div style="display:grid;grid-template-columns:1fr 1.3fr auto;gap:8px;margin-bottom:6px"><input class="in" value="${esc(m.n)}" oninput="S.rxfix.meds[${i}].n=this.value"><input class="in" value="${esc(m.how || '')}" placeholder="1-0-1 · after food · 5 days" oninput="S.rxfix.meds[${i}].how=this.value"><button class="btn3" onclick="S.rxfix.meds.splice(${i},1);A.modal('rxfix','${id}')">✕</button></div>`).join('')}<button class="link" onclick="S.rxfix.meds.push({n:'',how:''});A.modal('rxfix','${id}')">＋ ${H('Add medicine', 'Dawai jodo')}</button></div>
   <div class="fld"><label>${H('Note (kept with the new version)', 'Note (nayi ke saath)')}</label><input class="in" value="${esc(F.note)}" placeholder="${H('e.g. Azithromycin 3 days, not 5', 'jaise Azithromycin 3 din, 5 nahi')}" oninput="S.rxfix.note=this.value"></div></div>
  <div class="foot"><button class="btn2" onclick="A.modal(null)">${H('Cancel', 'Rehne do')}</button><button class="btn" onclick="A.rxFix('${id}')">${H('Save version', 'Version save karo')} ${(r.ver || 1) + 1}</button></div></div>`; };
A.rxFix = async id => { const F = S.rxfix; if (!F || !F.why) { toast(H('Choose what is wrong.', 'Kya galat hai, chuno.'), true); return; }
  const r = await A.run('v8_rx_correct', { id, why: [F.why, F.note].filter(Boolean).join(' — '), rx: { finding: F.finding, advice: F.advice, meds: F.meds.filter(m => String(m.n).trim()) } }, H('Corrected. Version saved.', 'Sudhaar diya. Version save.'));
  if (r) { S.rxfix = null; A.modal('rxview', r.rx); } };
/** Spectacle prescription alone — the slip the patient takes to the optician (A5 / A6). */
A.printGlasses = id => { const r = (L().rx || []).find(x => x.id === id); if (!r || !r.eye) return; const p = patient(r.pid) || {}; const d = doctor();
  printOut(headHtml() + `<div style="text-align:center;font-weight:800;font-size:1.2em;letter-spacing:.5px;margin:4px 0 10px">SPECTACLE PRESCRIPTION</div>
    <div style="display:flex;justify-content:space-between" class="sm"><span>${esc(p.name || '')} · ${p.age ? p.age + ' y' : ''} ${esc(p.sex || '')} · ${esc(p.uhid || '')}</span><span>${dayLong(r.date)}</span></div>${eyeTable(r.eye)}
    <div style="margin-top:10px" class="sm">Valid for one year. Wear as advised. Get your eyes checked again if the vision changes.</div><div style="text-align:right;margin-top:30px"><b>${esc(d.name)}</b><span class="sm">${esc(d.deg || '')}${d.reg ? ' · Reg. ' + esc(d.reg) : ''}</span></div>`, 'doc', 'Glasses prescription'); };
A.printRx = async id => { const r = (L().rx || []).find(x => x.id === id); if (!r) return; if (r.sk) await A.skLoad(r.id); printOut(padHtml(patient(r.pid) || {}, r, r.vitals, true), 'doc', 'Prescription', 'rx'); };
