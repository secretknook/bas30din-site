/** Small helpers used by every screen. */
export const $ = s => document.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 0.9.28: paise show only when there are any (₹17.50), whole rupees stay ₹1,200
export const rs = n => { const v = Math.round((Number(n) || 0) * 100) / 100; return '₹' + v.toLocaleString('en-IN', Number.isInteger(v) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
export const digits = s => String(s ?? '').replace(/\D/g, '');
export const fmtPhone = p => { if (String(p || '').includes('•')) return String(p).split('#')[0]; const d = digits(p).slice(-10); return d.length === 10 ? d.slice(0, 5) + ' ' + d.slice(5) : d; };
export const initials = n => String(n || '?').replace(/^Dr\.?\s*/i, '').split(/\s+/).filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase();
export const SEX = { M: 'Male', F: 'Female', O: 'Other' };
/** Minute of the day (0–1439) → "2:41 PM". */
export const hm = m => { m = Math.round(Number(m) || 0); const h = Math.floor(m / 60) % 24, mi = m % 60; return `${((h + 11) % 12) + 1}:${String(mi).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dt = d => { const [y, m, dd] = String(d).split('-').map(Number); return new Date(y, m - 1, dd); };
export const dayText = (d, today) => { if (!d) return '—'; if (d === today) return 'Today'; const x = dt(d); return `${x.getDate()} ${MON[x.getMonth()]}`; };
/** Expiry dates: month and year (a weekday without the year was confusing on medicine batches) — audit 29 Nov. */
export const expText = d => { const x = dt(d); return `${MON[x.getMonth()]} ${x.getFullYear()}`; };
export const dayLong = d => { const x = dt(d); return `${DOW[x.getDay()]}, ${x.getDate()} ${MON[x.getMonth()]}`; };
export const addDays = (d, n) => { const x = dt(d); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
export const daysBetween = (a, b) => Math.round((dt(b) - dt(a)) / 864e5);
export const monthOf = d => String(d).slice(0, 7);
export const monthName = ym => { const [y, m] = ym.split('-').map(Number); return `${MON[m - 1]} ${y}`; };
export const isDigits = s => /^\d+$/.test(String(s).replace(/\s/g, ''));

/** Rupees in words for bills: 3000 → "Three Thousand". */
export function inWords(n) {
  n = Math.round(n); if (!n) return 'Zero';
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = x => x < 20 ? a[x] : b[Math.floor(x / 10)] + (x % 10 ? ' ' + a[x % 10] : '');
  const three = x => (x >= 100 ? a[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' ' : '') : '') + (x % 100 ? two(x % 100) : '');
  const parts = []; const cr = Math.floor(n / 1e7), lk = Math.floor(n / 1e5) % 100, th = Math.floor(n / 1e3) % 100, rest = n % 1000;
  if (cr) parts.push(two(cr) + ' Crore'); if (lk) parts.push(two(lk) + ' Lakh'); if (th) parts.push(two(th) + ' Thousand'); if (rest) parts.push(three(rest));
  return parts.join(' ');
}

import qrcode from '../vendor/qrcode.mjs';
/** A real, scannable QR code as SVG (made on this computer — works with no internet). */
export function qrSvg(text = '', cls = 'qr') {
  const q = qrcode(0, 'M'); q.addData(String(text)); q.make(); const n = q.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" class="${cls}" shape-rendering="crispEdges"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#111"/></svg>`;
}
/** UPI payment link: any UPI app opens it with the amount already filled in. */
export const upiLink = (id, name, amount, note) => `upi://pay?pa=${encodeURIComponent(id)}&pn=${encodeURIComponent(name || '')}&am=${Number(amount).toFixed(2)}&cu=INR&tn=${encodeURIComponent(note || '')}`;

let toastT;
export function toast(msg, err = false) {
  let t = document.querySelector('.toast'); if (!t) { t = document.createElement('div'); document.body.appendChild(t); }
  t.className = 'toast' + (err ? ' err' : ''); t.textContent = msg; clearTimeout(toastT); toastT = setTimeout(() => t.remove(), err ? 5000 : 2600);
}
/** CSV download for Excel. */
export function downloadCsv(name, head, rows) {
  const q = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const blob = new Blob(['﻿' + [head, ...rows].map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Code 128 (set B) barcode as SVG — for bill and receipt numbers (scanners read it back as text). */
const C128 = ['212222','222122','222221','121223','121322','131222','122213','122312','132212','221213','221312','231212','112232','122132','122231','113222','123122','123221','223211','221132','221231','213212','223112','312131','311222','321122','321221','312212','322112','322211','212123','212321','232121','111323','131123','131321','112313','132113','132311','211313','231113','231311','112133','112331','132131','113123','113321','133121','313121','211331','231131','213113','213311','213131','311123','311321','331121','312113','312311','332111','314111','221411','431111','111224','111422','121124','121421','141122','141221','112214','112412','122114','122411','142112','142211','241211','221114','413111','241112','134111','111242','121142','121241','114212','124112','124211','411212','421112','421211','212141','214121','412121','111143','111341','131141','114113','114311','411113','411311','113141','114131','311141','411131','211412','211214','211232','2331112'];
export function barcodeSvg(text, h = 36) {
  const s = String(text).replace(/[^\x20-\x7E]/g, ''); const codes = [104, ...[...s].map(c => c.charCodeAt(0) - 32)];
  codes.push(codes.reduce((a, c, i) => a + c * (i || 1), 0) % 103); codes.push(106);
  let x = 10, bars = ''; for (const c of codes) { const p = C128[c]; for (let i = 0; i < p.length; i++) { const w = Number(p[i]); if (i % 2 === 0) bars += `<rect x="${x}" y="0" width="${w}" height="${h}"/>`; x += w; } }
  return `<svg viewBox="0 0 ${x + 10} ${h}" width="${(x + 10) * 1.1}" height="${h}" preserveAspectRatio="none" fill="#111" aria-label="${s}">${bars}</svg>`;
}
