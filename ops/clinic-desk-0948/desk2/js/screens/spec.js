/**
 * Speciality pads on the doctor sheet: Gynae (pregnancy / ANC) and Cardio (heart).
 * Open by themselves for a gynae / heart doctor; for anyone else they wait as one word in "＋ jodo".
 * Dates are worked out for the doctor (EDD and weeks from LMP) — nothing to calculate by hand.
 */
import { S, draw } from '../core.js';
import { L, doctor, T } from '../data.js';
import { esc, addDays, dayLong } from '../util.js';
import { H } from '../lang.js';

const A = window.A;
// 1 Dec 2026 (Alok): follows THIS doctor's department; the clinic type counts only when the doctor has none set
const docText = () => { const d = doctor() || {}; const own = ((d.spec || '') + ' ' + (d.dept || '')).trim(); return (own || L().type || '').toLowerCase(); };
export const isGynaeDoc = () => /gyn|obst|obg|women|matern|ivf|fertil/.test(docText());
export const isCardioDoc = () => /cardi|heart/.test(docText());

/* ---------- dates ---------- */
const dY = d => `${dayLong(d)} ${String(d).slice(0, 4)}`;
const dd = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
/** From LMP: EDD (Naegele, +280 days) and weeks+days today. Returns {} when LMP is missing or odd. */
export function obCalc(ob, today = T()) {
  const lmp = ob && ob.lmp; if (!lmp || isNaN(new Date(lmp))) return {};
  const d = dd(lmp, today); if (d < 0 || d > 310) return { bad: true };
  const edd = addDays(lmp, 280); return { edd, ga: `${Math.floor(d / 7)}w ${d % 7}d`, wk: Math.floor(d / 7), tri: d < 98 ? 1 : d < 196 ? 2 : 3 };
}

const field = (obj, k, l, ph = '', type = 'text', w = '') => `<div class="fld sp9" ${w ? `style="flex:${w}"` : ''}><label>${l}</label><input class="in" type="${type}" id="${obj}_${k}" value="${esc((S[obj] || {})[k] || '')}" placeholder="${esc(ph)}" ${type === 'date' ? `onchange="A.spSet('${obj}','${k}',this.value,1)"` : `oninput="A.spSet('${obj}','${k}',this.value)"`}></div>`;
const tog = (obj, k, opts) => `<div class="tapchips">${opts.map(([v, l]) => { const on = String((S[obj] || {})[k] || '').split(', ').includes(v); return `<button class="${on ? 'on' : ''}" onclick="A.spTog('${obj}','${k}','${v}')">${l}</button>`; }).join('')}</div>`;
const one = (obj, k, opts) => `<div class="tapchips">${opts.map(([v, l]) => { const cur = (S[obj] || {})[k] || ''; return `<button class="${cur === v ? 'on' : ''}" onclick="A.spSet('${obj}','${k}',${cur === v && v ? "''" : `'${v}'`},1)">${l}</button>`; }).join('')}</div>`;

/* ---------- Gynae / ANC ---------- */
const RISK = [['anaemia', 'Anaemia'], ['pih', 'High BP (PIH)'], ['gdm', 'Sugar (GDM)'], ['lscs', 'Previous C-section'], ['twins', 'Twins'], ['thyroid', 'Thyroid'], ['rhneg', 'Rh negative'], ['age35', 'Age 35+'], ['loss', 'Previous loss']];
export function gynaeBox() { const O = S.ob || (S.ob = {}); const c = obCalc(O); const preg = O.preg !== 'no';
  return `<div class="spbox" id="sp_ob">
    ${one('ob', 'preg', [['', H('Pregnant', 'Garbhvati')], ['no', H('Not pregnant', 'Garbh nahi')]])}
    <div class="sprow">${field('ob', 'lmp', H('LMP (last period)', 'LMP (aakhri period)'), '', 'date', '1.3')}
      ${preg ? `<div class="spcalc">${c.edd ? `<span>EDD <b>${dY(c.edd)}</b></span><span>${H('Now', 'Abhi')} <b>${c.ga}</b> · ${['', '1st', '2nd', '3rd'][c.tri]} trimester</span>` : c.bad ? `<span class="sm">${H('Check the LMP date', 'LMP ki date dekh lo')}</span>` : `<span class="sm">${H('Put LMP — EDD and weeks come by themselves', 'LMP daalo — EDD aur hafte khud aa jaayenge')}</span>`}</div>` : field('ob', 'cycle', H('Cycle', 'Period'), H('e.g. 28-30 days, regular', 'jaise 28-30 din, regular'), 'text', '2')}</div>
    <div class="sprow">${field('ob', 'g', 'G', '2', 'text', '.5')}${field('ob', 'p', 'P', '1', 'text', '.5')}${field('ob', 'l', 'L', '1', 'text', '.5')}${field('ob', 'a', 'A', '0', 'text', '.5')}${preg ? field('ob', 'usg', H('USG dating / EDD', 'USG se EDD'), 'e.g. 12w 3d on 2 Nov', 'text', '2') : ''}</div>
    ${preg ? `<div class="sprow">${field('ob', 'fh', H('Fundal height (cm)', 'Fundal height (cm)'), '24')}${field('ob', 'fhs', H('Fetal heart /min', 'Bachche ki dhadkan /min'), '140')}${field('ob', 'pres', H('Presentation', 'Position'), 'Cephalic')}${field('ob', 'hb', 'Hb', '11.2')}${field('ob', 'bg', H('Blood group', 'Blood group'), 'B+')}</div>
    <div class="sprow">${field('ob', 'td', H('Td doses', 'Td teeka'), '1 / 2 / booster')}${field('ob', 'anc', H('Next check-up', 'Agla check-up'), '', 'date')}${field('ob', 'note', H('Note', 'Note'), H('e.g. movements good', 'jaise halchal theek hai'), 'text', '2')}</div>
    <div class="sm" style="margin:8px 0 2px">${H('Watch for', 'Dhyaan rakhna')}</div>${tog('ob', 'risk', RISK)}` : ''}</div>`; }
export function obPrint(ob) { if (!ob || !Object.keys(ob).length) return ''; const c = obCalc(ob); const gp = ['g', 'p', 'l', 'a'].filter(k => ob[k]).map(k => k.toUpperCase() + ob[k]).join(' ');
  const rows = ob.preg === 'no' ? [ob.lmp && 'LMP ' + dY(ob.lmp), ob.cycle && 'Cycle ' + ob.cycle, gp]
    : [ob.lmp && 'LMP ' + dY(ob.lmp), c.edd && 'EDD ' + dY(c.edd), c.ga && 'GA ' + c.ga, gp, ob.usg && 'USG ' + ob.usg, ob.fh && 'FH ' + ob.fh + ' cm', ob.fhs && 'FHS ' + ob.fhs + '/min', ob.pres, ob.hb && 'Hb ' + ob.hb, ob.bg && 'Blood group ' + ob.bg, ob.td && 'Td ' + ob.td, ob.risk && 'Watch: ' + ob.risk.split(', ').map(k => (RISK.find(r => r[0] === k) || [k, k])[1]).join(', '), ob.anc && 'Next check-up ' + dY(ob.anc), ob.note];
  return `<div style="margin-top:6px"><b>${ob.preg === 'no' ? 'Gynae' : 'Pregnancy (ANC)'}:</b> ${esc(rows.filter(Boolean).join(' · '))}</div>`; }
export const obFilled = ob => ob && Object.entries(ob).some(([k, v]) => k !== 'preg' && v);

/* ---------- Cardio ---------- */
const ECG = [['nsr', 'Normal sinus rhythm'], ['ste', 'ST elevation'], ['std', 'ST depression'], ['twi', 'T inversion'], ['lvh', 'LVH'], ['af', 'AF'], ['lbbb', 'LBBB'], ['rbbb', 'RBBB'], ['q', 'Q waves']];
const RF = [['dm', 'Diabetes'], ['htn', 'High BP'], ['smoke', 'Smoker'], ['lipid', 'High cholesterol'], ['fam', 'Family history'], ['obese', 'Overweight'], ['ckd', 'Kidney disease']];
export const ecgNames = v => v ? v.split(', ').map(k => (ECG.find(r => r[0] === k) || [k, k])[1]).join(', ') : '';
export function cardioBox() {
  return `<div class="spbox" id="sp_cardio">
    <div class="sm">${H('Chest pain', 'Seene mein dard')}</div>${one('cardio', 'pain', [['none', H('None', 'Nahi')], ['typical', H('Typical (on effort)', 'Mehnat pe')], ['atypical', 'Atypical'], ['rest', H('At rest', 'Aaraam mein bhi')]])}
    <div class="sm" style="margin-top:8px">${H('Breathlessness (NYHA)', 'Saans phoolna (NYHA)')}</div>${one('cardio', 'nyha', [['I', 'I'], ['II', 'II'], ['III', 'III'], ['IV', 'IV']])}
    <div class="sm" style="margin-top:8px">ECG</div>${tog('cardio', 'ecg', ECG)}
    <div class="sprow">${field('cardio', 'rate', H('ECG rate /min', 'ECG rate /min'), '78')}${field('cardio', 'ef', 'Echo EF %', '55')}${field('cardio', 'echo', H('Echo note', 'Echo note'), 'e.g. RWMA in LAD territory', 'text', '2')}</div>
    <div class="sprow">${field('cardio', 'ldl', 'LDL', '96')}${field('cardio', 'hdl', 'HDL', '42')}${field('cardio', 'tg', 'TG', '160')}${field('cardio', 'trop', 'Troponin', 'negative')}${field('cardio', 'a1c', 'HbA1c', '6.8')}</div>
    <div class="sm" style="margin:8px 0 2px">${H('Risk factors', 'Risk')}</div>${tog('cardio', 'rf', RF)}</div>`; }
export function cardioPrint(c) { if (!c || !Object.keys(c).length) return ''; const lab = (k, l) => c[k] ? `${l} ${c[k]}` : '';
  const name = (list, v) => v ? v.split(', ').map(k => (list.find(r => r[0] === k) || [k, k])[1]).join(', ') : '';
  const rows = [c.pain && c.pain !== 'none' && 'Chest pain: ' + c.pain, c.nyha && 'NYHA ' + c.nyha, c.ecg && 'ECG: ' + name(ECG, c.ecg) + (c.rate ? ` (${c.rate}/min)` : ''), lab('ef', 'EF') + (c.ef ? '%' : ''), c.echo && 'Echo: ' + c.echo, lab('ldl', 'LDL'), lab('hdl', 'HDL'), lab('tg', 'TG'), lab('trop', 'Troponin'), lab('a1c', 'HbA1c'), c.rf && 'Risk: ' + name(RF, c.rf)];
  return `<div style="margin-top:6px"><b>Heart:</b> ${esc(rows.filter(Boolean).join(' · '))}</div>`; }
export const cardioFilled = c => c && Object.values(c).some(Boolean);

Object.assign(A, {
  spSet(obj, k, v, redraw) { const o = S[obj] || (S[obj] = {}); if (v) o[k] = v; else delete o[k]; if (redraw) draw(); },
  spTog(obj, k, v) { const o = S[obj] || (S[obj] = {}); const a = String(o[k] || '').split(', ').filter(Boolean); const i = a.indexOf(v); if (i >= 0) a.splice(i, 1); else a.push(v); if (a.length) o[k] = a.join(', '); else delete o[k]; draw(); },
});
