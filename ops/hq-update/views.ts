/**
 * What each HQ screen shows. Read-only: these never change anything.
 * Every number on Today and Clinics is worked out here from the database, never typed by hand.
 */
import type { Q } from '../db/index.ts';
import { isLive } from './live.ts';
import { deskUp } from './desk.ts';
import { FEATURES, LIMITS, effective, statusOf, type Plan } from './clinics.ts';
import { todayIST, shortDate, daysBetween, addDays } from './util.ts';
import { keyPrint } from './licence.ts';

export const ago = (t: Date | string | null) => {
  if (!t) return '';
  const s = (Date.now() - new Date(t).getTime()) / 1000;
  if (s < 90) return 'now'; if (s < 3600) return `${Math.round(s / 60)} min`; if (s < 86400) return `${Math.round(s / 3600)} h`;
  return `${Math.round(s / 86400)} d`;
};
export const istTime = (t: Date | string) => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).toUpperCase();
export const istDay = (t: Date | string) => new Date(new Date(t).getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);

export async function plansMap(q: Q) {
  const ps = await q.query<Plan>('SELECT * FROM plans ORDER BY sort, id');
  return new Map(ps.map(p => [p.id, p]));
}
async function lastPayments(q: Q) {
  const rows = await q.query(`SELECT DISTINCT ON (clinic_id) * FROM payments ORDER BY clinic_id, created_at DESC, id DESC`);
  return new Map(rows.map(r => [r.clinic_id, r]));
}

/** One row per clinic, already in plain words. */
export async function clinicRows(q: Q) {
  const plans = await plansMap(q), pays = await lastPayments(q), today = todayIST();
  const latest = (await q.one<{ v: string }>(`SELECT value->>'latest' AS v FROM settings WHERE key='versions'`))?.v || '';
  const cs = await q.query(`SELECT * FROM clinics WHERE left_at IS NULL AND deleted_at IS NULL ORDER BY name, city, id`);
  return cs.map(c => {
    const p = plans.get(c.plan_id)!; const st = statusOf(c, p, pays.get(c.id), today); const e = effective(c, p);
    const offlineH = c.last_seen ? (Date.now() - new Date(c.last_seen).getTime()) / 3600_000 : null;
    const online = isLive(c.id) || (offlineH != null && offlineH < 0.25) || (!!c.desk_id && deskUp()); // clinics on Clinic Desk online are online while it answers
    const backupDay = c.last_backup ? istDay(c.last_backup) : null;
    const behind = latest && c.version && c.version !== latest;
    return {
      id: c.id, appId: c.app_id, name: c.name, city: c.city, logo: c.logo_img || '', paused: !!c.signin_blocked, kind: c.kind, plan: p.name, status: st, monthly: e.monthly,
      paying: st.kind === 'paid' || st.kind === 'late' || st.kind === 'grace',
      connection: c.last_seen == null && !online ? { ok: false, text: 'Not connected yet' } : online ? { ok: true, text: 'Online' } : { ok: false, text: `Offline ${Math.round(offlineH!)} h` },
      offline: c.last_seen != null && !online && offlineH! >= 24,
      software: !c.version ? '—' : behind ? 'Update waiting' : 'Up to date',
      backup: !c.last_backup ? { ok: false, text: '—' } : !c.backup_ok ? { ok: false, bad: true, text: "Didn't run" } : backupDay === today ? { ok: true, text: 'Today' } : { ok: false, text: backupDay === addDays(today, -1) ? 'Yesterday' : shortDate(backupDay!) },
      usage: c.usage || {}, limits: e.limits,
      patients_today: c.usage?.patients_today ?? 0, week: c.usage?.week || [],
    };
  });
}

export async function today(q: Q) {
  const rows = await clinicRows(q);
  const t = todayIST();
  const paying = rows.filter(r => r.paying);
  const monthly = paying.reduce((s, r) => s + r.monthly, 0);
  const firstOfMonth = t.slice(0, 8) + '01';
  const patients = rows.reduce((s, r) => s + (r.usage.patients_today || 0), 0);
  const patientsLastWeek = rows.reduce((s, r) => s + (r.usage.patients_same_day_last_week || 0), 0);
  const wa = rows.reduce((s, r) => s + (r.usage.wa_sent_today || 0), 0);
  const online = rows.filter(r => r.connection.ok).length;
  // paying clinics week by week (last 12 weeks), from first payment dates
  const firstPaid = await q.query(`SELECT clinic_id, min(paid_on) AS d FROM payments WHERE status='ok' GROUP BY clinic_id`);
  const weeks: { label: string; n: number }[] = [];
  for (let i = 11; i >= 0; i--) {
    const end = addDays(t, -7 * i);
    const n = firstPaid.filter(f => f.d <= end && paying.some(p => p.id === f.clinic_id)).length;
    const [, m, d] = end.split('-').map(Number);
    weeks.push({ label: d <= 7 ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1] : '', n });
  }
  const startMonthMrr = await q.one<{ s: number }>(`SELECT coalesce(sum(amount),0)::int AS s FROM payments WHERE status='ok' AND paid_on >= $1`, [firstOfMonth]);
  const todo: any[] = [];
  for (const r of rows) {
    if (r.status.kind === 'late') todo.push({ id: r.id, name: r.name, text: `${r.status.text}.`, act: 'Send payment link', rank: 1 });
    else if (r.status.kind === 'grace') todo.push({ id: r.id, name: r.name, text: `${r.status.text.replace('Not paid · ', "Didn't pay. ").replace('view-only', 'View-only')}.`, act: 'Call owner', rank: 1 });
    else if (r.status.kind === 'trial' && Number(r.status.text.match(/(\d+) day/)?.[1]) <= 10) todo.push({ id: r.id, name: r.name, text: `Trial ends in ${r.status.text.match(/(\d+) day/)![1]} days.`, act: 'Send payment link', rank: 2 });
    if (r.offline) todo.push({ id: r.id, name: r.name, text: `Offline for ${r.connection.text.match(/\d+/)?.[0]} hours.`, act: 'Open', rank: 3 });
    if (r.backup.bad) todo.push({ id: r.id, name: r.name, text: "Last night's backup didn't run.", act: 'Open', rank: 3 });
  }
  todo.sort((a, b) => a.rank - b.rank);
  const feed = await q.query(`SELECT e.at, e.text, c.name FROM clinic_events e JOIN clinics c ON c.id=e.clinic_id ORDER BY e.at DESC LIMIT 7`);
  return {
    date: t, clinics: rows.length, payingCount: paying.length,
    patients, patientsChange: patientsLastWeek ? Math.round((patients - patientsLastWeek) / patientsLastWeek * 100) : null,
    wa, noShows: (await q.one<{ value: any }>(`SELECT value FROM settings WHERE key='no_show_rate'`))?.value ?? null,
    monthly, receivedThisMonth: startMonthMrr?.s ?? 0, online, offline: rows.filter(r => r.offline).length,
    weeks, todo, feed: feed.map(f => ({ ago: ago(f.at), clinic: f.name, text: f.text })),
    demo: rows.length === 0,
  };
}

export async function clinicPage(q: Q, id: string, pubKey: string) {
  const c = await q.one('SELECT * FROM clinics WHERE id=$1 AND deleted_at IS NULL', [id]);
  if (!c) return null;
  const plans = await plansMap(q); const p = plans.get(c.plan_id)!;
  const lastPay = await q.one(`SELECT * FROM payments WHERE clinic_id=$1 ORDER BY created_at DESC, id DESC LIMIT 1`, [id]);
  const st = statusOf(c, p, lastPay); const e = effective(c, p);
  const lic = await q.one(`SELECT body, made_at FROM licences WHERE clinic_id=$1 ORDER BY id DESC LIMIT 1`, [id]);
  const pcs = await q.query(`SELECT * FROM clinic_computers WHERE clinic_id=$1 ORDER BY is_main DESC, name`, [id]);
  const hist = await q.query(`SELECT at, who, text FROM audit WHERE target=$1 ORDER BY at DESC LIMIT 6`, [id]);
  const pays = await q.query(`SELECT * FROM payments WHERE clinic_id=$1 ORDER BY paid_on DESC, id DESC`, [id]);
  const today = todayIST();
  return {
    id: c.id, name: c.name, city: c.city, kind: c.kind, address: c.address, gstin: c.gstin, logo: c.logo_img || '', left: !!c.left_at, onDesk: !!c.desk_id,
    owner: { name: c.owner_name, mobile: c.owner_mobile.replace(/\d{3}(\d{2})$/, '•••$1'), email: c.owner_email, signedIn: c.owner_signed_in },
    blocked: c.signin_blocked, status: st, plan: { id: p.id, name: p.name, price: p.price_month, extraLogin: p.extra_login_price, extraGb: p.extra_gb_price, grace: p.grace_days },
    monthly: e.monthly, paidTill: st.end, extras: { logins: c.extra_logins, gb: c.extra_gb },
    features: Object.entries(FEATURES).map(([k, label]) => ({ key: k, label, inPlan: p.features.includes(k), on: e.features.includes(k), why: c.feature_overrides?.[k] ? `${c.feature_overrides[k].on ? 'Given' : 'Taken off'} by ${c.feature_overrides[k].by} on ${shortDate(c.feature_overrides[k].at)} — ${c.feature_overrides[k].why}` : '' })),
    limits: Object.entries(LIMITS).map(([k, label]) => {
      const used = k === 'storage_gb' ? Math.round((c.usage?.storage_mb ?? 0) / 102.4) / 10 : k === 'wa_msgs' ? c.usage?.wa_month ?? 0 : c.usage?.[k] ?? 0;
      return { key: k, label: k === 'wa_msgs' ? 'WhatsApp messages this month' : label.replace(' (GB)', ''), used, allowed: e.limits[k] ?? 0, plan: p.limits[k] ?? 0, unit: k === 'storage_gb' ? 'GB' : '', changed: !!c.limit_overrides?.[k] || (k === 'logins' && c.extra_logins > 0) || (k === 'storage_gb' && c.extra_gb > 0) };
    }),
    computers: pcs.map(x => ({ name: x.name, main: x.is_main, online: x.last_seen && Date.now() - new Date(x.last_seen).getTime() < 15 * 60_000, lastBackup: x.last_backup ? (istDay(x.last_backup) === today ? 'backup ' + istTime(x.last_backup).replace(':00', '') : 'backup ' + shortDate(istDay(x.last_backup))) : '' })),
    safety: { lastCheck: c.last_seen ? ago(c.last_seen) : 'never', key: keyPrint(pubKey), licenceMade: lic ? shortDate(istDay(lic.made_at)) : '' },
    history: hist.map(h => ({ when: istDay(h.at) === today ? 'Today, ' + istTime(h.at) : shortDate(istDay(h.at)), text: `${h.who === 'HQ' ? '' : h.who.split(' ')[0] + ' '}${h.text}` })),
    receipts: pays.filter(x => x.status === 'ok').length,
    payments: pays.map(x => ({ date: shortDate(x.paid_on), amount: x.amount, how: x.method + (x.ref ? ' · ' + x.ref : ''), receipt: x.receipt_no, status: x.status })),
    joined: shortDate(new Date(c.created_at).toISOString().slice(0, 10)), note: c.note,
    linked: !!c.sync_key_hash || !!c.desk_id, live: isLive(c.id) || (!!c.desk_id && deskUp()), lastSeen: c.last_seen ? ago(c.last_seen) : '', version: c.version, errors24h: c.health?.errors24h ?? 0,
    facts: { staff: c.health?.staff || [], branches: c.usage?.branches ?? null, doctors: c.usage?.doctors ?? null, computers: c.usage?.computers ?? null, computersOn: c.usage?.computers_on ?? c.health?.computersOn ?? null, wa: c.health?.wa || null, patientsToday: c.usage?.patients_today ?? null },
    tickets: (await q.query(`SELECT id, title, status, at FROM tickets WHERE clinic_id=$1 AND status <> 'closed' ORDER BY at DESC LIMIT 5`, [id])).map(t => ({ id: t.id, title: t.title, status: t.status, when: ago(t.at) })),
    requests: (await q.query(`SELECT * FROM hq_actions WHERE clinic_id=$1 AND kind NOT IN ('licence','remote_end','update') ORDER BY made_at DESC LIMIT 6`, [id]))
      .map(a => ({ id: a.id, kind: a.kind, status: a.status, result: a.result, when: istDay(a.made_at) === today ? istTime(a.made_at) : shortDate(istDay(a.made_at)) })),
  };
}

export async function money(q: Q) {
  const t = todayIST(); const first = t.slice(0, 8) + '01';
  const rows = await clinicRows(q);
  const got = await q.one<{ s: number; n: number }>(`SELECT coalesce(sum(amount),0)::int AS s, count(*)::int AS n FROM payments WHERE status='ok' AND paid_on >= $1`, [first]);
  const due = rows.filter(r => r.status.end && r.status.end >= t && daysBetween(t, r.status.end) <= 7 && r.status.kind !== 'trial');
  const late = rows.filter(r => r.status.kind === 'late' || r.status.kind === 'grace');
  const list = await q.query(`SELECT p.*, c.name FROM payments p JOIN clinics c ON c.id=p.clinic_id ORDER BY p.paid_on DESC, p.id DESC LIMIT 100`);
  const gst = (await q.one(`SELECT value FROM settings WHERE key='company'`))?.value?.gstin;
  return {
    month: new Date(t + 'T00:00:00Z').toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    received: got!.s, count: got!.n,
    dueNext7: due.reduce((s, r) => s + r.monthly, 0), dueCount: due.length,
    late: late.reduce((s, r) => s + r.monthly, 0), lateNames: late.map(r => r.name),
    payments: list.map(p => ({ date: shortDate(p.paid_on), clinic: p.name, clinicId: p.clinic_id, amount: p.amount, how: p.method + (p.ref ? ' · ' + p.ref : ''), by: p.marked_by, receipt: p.receipt_no, failed: p.status === 'failed' })),
    gst: !!gst,
  };
}

export async function history(q: Q, kind?: string, search?: string) {
  const where: string[] = [], args: any[] = [];
  if (kind && kind !== 'all') { args.push(kind); where.push(`kind=$${args.length}`); }
  if (search) { args.push('%' + search + '%'); where.push(`(text ILIKE $${args.length} OR who ILIKE $${args.length} OR target ILIKE $${args.length})`); }
  const rows = await q.query(`SELECT * FROM audit ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY at DESC LIMIT 200`, args);
  const t = todayIST();
  return rows.map(r => ({ when: istDay(r.at) === t ? 'Today ' + istTime(r.at) : shortDate(istDay(r.at)) + ' ' + istTime(r.at), who: r.who === 'HQ' && r.action === 'signin.denied' ? 'Someone' : r.who.split(' ')[0], text: r.text.replace(/^Someone /, ''), warn: r.action === 'signin.denied' }));
}

export async function team(q: Q) {
  const ms = await q.query(`SELECT * FROM members WHERE status <> 'removed' ORDER BY (role='Owner') DESC, created_at`);
  return ms.map(m => ({
    id: m.id, name: m.name, email: /@id\.okaybridge$/.test(m.email) ? '' : m.email, loginId: m.login_id || '', hasPassword: !!m.password_hash, role: m.role, perms: m.perms, worksFrom: m.works_from, tz: m.tz, outside: m.outside,
    accessEnds: m.access_ends ? shortDate(m.access_ends) : null, status: m.status, doingNow: m.doing_now,
    online: m.last_active && Date.now() - new Date(m.last_active).getTime() < 10 * 60_000,
    lastActive: m.last_active ? ago(m.last_active) : '', invitedAgo: m.status === 'invited' ? ago(m.created_at) : '',
  }));
}

/* ---------- Part 2 screens ---------- */
const statusWord: Record<string, string> = { queued: 'Waiting for the clinic to check in', sent: 'Sent to the clinic', ask: 'Waiting for the owner to allow', ok: 'Allowed', no: 'Owner said no', done: 'Done', failed: 'Failed', ended: 'Ended', cancelled: 'Cancelled' };
export async function helpList(q: Q) {
  const rows = await q.query(`SELECT a.*, c.name FROM hq_actions a JOIN clinics c ON c.id=a.clinic_id WHERE a.kind NOT IN ('licence','remote_end','update','rollback') ORDER BY a.made_at DESC LIMIT 100`);
  const t = todayIST();
  return rows.map(a => {
    let st = statusWord[a.status] || a.status; let kind = a.status;
    if (a.status === 'ok' && a.kind === 'remote_help') {
      const left = Math.round((new Date(a.answered_at).getTime() + a.minutes * 60_000 - Date.now()) / 60_000);
      if (left > 0) st = `Open · ${left} min left`; else { st = 'Ended · time up'; kind = 'ended'; }
    }
    return { id: a.id, clinic: a.name, clinicId: a.clinic_id, kind: a.kind, who: a.made_by.split(' ')[0], why: a.why, minutes: a.minutes, status: kind, text: st, result: a.result,
      when: istDay(a.made_at) === t ? 'Today ' + istTime(a.made_at) : shortDate(istDay(a.made_at)) };
  });
}

export async function updates(q: Q) {
  const rels = await q.query(`SELECT * FROM releases ORDER BY made_at DESC LIMIT 30`);
  const counts = await q.query(`SELECT version, count(*)::int AS n FROM clinics WHERE left_at IS NULL AND version <> '' GROUP BY version`);
  const by = Object.fromEntries(counts.map(c => [c.version, c.n]));
  const total = (await q.one<{ n: number }>(`SELECT count(*)::int AS n FROM clinics WHERE left_at IS NULL AND sync_key_hash IS NOT NULL`))!.n;
  const probs = await q.query(`SELECT c.version, count(*)::int AS n FROM tickets t JOIN clinics c ON c.id=t.clinic_id WHERE t.kind='error' AND t.at > now() - interval '24 hours' GROUP BY c.version`);
  const p = Object.fromEntries(probs.map(x => [x.version, x.n]));
  const vers = (await q.one(`SELECT value FROM settings WHERE key='versions'`))?.value || {};
  return { total, min: vers.min || '', releases: rels.map(r => ({ version: r.version, notes: r.notes, status: r.status, stage: r.stage, chosen: (r.clinics || []).length, clinics: by[r.version] || 0, problems: p[r.version] || 0, made: shortDate(istDay(r.made_at)), stageAt: shortDate(istDay(r.stage_at)), why: r.why_back, by: r.made_by.split(' ')[0] })) };
}

export async function backups(q: Q) {
  const rows = await clinicRows(q);
  const raw = await q.query(`SELECT id, last_backup, backup_ok FROM clinics WHERE left_at IS NULL`);
  const map = Object.fromEntries(raw.map(r => [r.id, r]));
  const list = rows.map(r => ({ id: r.id, name: r.name, ok: r.backup.ok, bad: !!r.backup.bad, text: r.backup.bad ? "Didn't run" : r.backup.text === '—' ? 'Not yet' : r.backup.text, at: map[r.id]?.last_backup ? istTime(map[r.id].last_backup) : '' }));
  list.sort((a, b) => Number(a.ok) - Number(b.ok) || Number(b.bad) - Number(a.bad));
  return { total: rows.length, ok: list.filter(x => x.ok).length, list };
}

/** Help tickets: the list (by status), and one ticket with its clinic's facts and the fixes run for it. */
export async function tickets(q: Q, status: string) {
  const st = ['open', 'waiting', 'closed'].includes(status) ? status : 'open';
  const counts = await q.one(`SELECT count(*) FILTER (WHERE status='open')::int AS open, count(*) FILTER (WHERE status='waiting')::int AS waiting, count(*) FILTER (WHERE status='closed')::int AS closed FROM tickets`);
  const rows = await q.query(`SELECT t.clinic_id, t.id, t.at, t.who, t.kind, t.title, t.body, t.status, c.name FROM tickets t JOIN clinics c ON c.id=t.clinic_id WHERE t.status=$1 ORDER BY t.at DESC LIMIT 200`, [st]);
  return { status: st, counts, rows: rows.map(t => ({ clinicId: t.clinic_id, id: t.id, clinic: t.name, title: t.title, body: t.body, who: t.who, kind: t.kind, when: ago(t.at) })) };
}
export async function ticket(q: Q, clinicId: string, id: string) {
  const t = await q.one(`SELECT t.*, c.name, c.plan_id, c.version, c.last_seen, c.health, c.usage, c.paid_till, c.desk_id FROM tickets t JOIN clinics c ON c.id=t.clinic_id WHERE t.clinic_id=$1 AND t.id=$2`, [clinicId, id]);
  if (!t) return null;
  const p = (await plansMap(q)).get(t.plan_id);
  const fixes = await q.query(`SELECT id, kind, status, result, made_by, made_at FROM hq_actions WHERE clinic_id=$1 AND made_at >= $2 AND kind NOT IN ('licence','remote_end','update') ORDER BY made_at`, [clinicId, t.at]);
  const d = t.diag || {};
  return {
    clinicId, id, clinic: t.name, title: t.title, body: t.body, who: t.who, kind: t.kind, status: t.status, when: ago(t.at), at: istTime(t.at),
    screen: d.screen || d.page || '', version: d.version || t.version, thread: Array.isArray(d.thread) ? d.thread.map((m: any) => ({ by: m.by, text: m.text, at: ago(m.at) })) : [],
    side: { plan: p?.name || '', paidTill: t.paid_till ? shortDate(String(t.paid_till).slice(0, 10)) : '', version: t.version || '', live: isLive(clinicId) || (!!t.desk_id && deskUp()), lastSeen: t.last_seen ? ago(t.last_seen) : 'never',
      staff: t.health?.staff || [], wa: t.health?.wa || null },
    fixes: fixes.map(a => ({ id: a.id, kind: a.kind, status: a.status, result: a.result, by: a.made_by.split(' ')[0], when: ago(a.made_at) })),
  };
}
