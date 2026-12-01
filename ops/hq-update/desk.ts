/**
 * HQ → Clinic Desk online (clinic.okaybridge.com, same server, port 8090). 30 Nov 2026.
 * HQ adds clinics and their people and sets passwords. Talks only over 127.0.0.1 with a shared key
 * (HQ_CD_KEY here = CD_ADMIN_KEY there, made once by deploy/gce/startup.sh).
 */
import { UserError } from './util.ts';

export const deskOn = () => !!(process.env.HQ_CD_URL && process.env.HQ_CD_KEY);
/** 1 Dec 2026: is Clinic Desk online answering? Checked every 30 s (a clinic that runs on it is online while it answers). */
let up = false, upAt = 0;
export function deskUp() {
  if (deskOn() && Date.now() - upAt > 30_000) { upAt = Date.now(); fetch(process.env.HQ_CD_URL!.replace(/\/$/, '') + '/health', { signal: AbortSignal.timeout(4000) }).then(r => { up = r.ok; }).catch(() => { up = false; }); }
  return up;
}
deskUp();

export async function desk(path: string, body?: any, ms = 15000) {
  if (!deskOn()) throw new UserError('Clinic Desk online is not connected on this server yet', 503);
  let r: Response;
  try {
    r = await fetch(process.env.HQ_CD_URL!.replace(/\/$/, '') + '/admin/hq/' + path, {
      method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-admin-key': process.env.HQ_CD_KEY! },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(ms) });
  } catch { throw new UserError('Clinic Desk is not answering right now. Try again in a minute.', 502); }
  const d: any = await r.json().catch(() => ({}));
  if (!r.ok || d.ok === false) throw new UserError(d.error || 'Clinic Desk said no', r.status >= 400 && r.status < 500 ? 400 : 502);
  return d;
}
