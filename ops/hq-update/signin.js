import { S, esc, LOGO, render, val } from '../app.js';
/* 1 Dec 2026 (Alok): after login show the logo, never the bare login page while home loads */
const hqSplash = () => { const r = document.getElementById('root'); if (r) r.innerHTML = `<div style="min-height:100vh;display:grid;place-items:center">${LOGO.replace('width="30" height="30"', 'width="52" height="52"')}</div>`; };

const google = `<svg width="18" height="18" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>`;
const wrap = inner => `<div style="min-height:100vh;display:grid;place-items:center"><div style="width:380px;text-align:center">
  <div class="brand" style="justify-content:center;padding:0 0 22px">${LOGO.replace('width="30" height="30"', 'width="56" height="56"')}</div>${inner}</div></div>`;

export async function signin() {
  if (S.password) return passwordScreen();
  if (S.mailCode) {
    let email = '';
    const err = t => { const e = document.getElementById('si-err'); if (e) e.textContent = t || ''; };
    const post = async (url, body) => { const r = await fetch(url, { method: 'POST', headers: { 'x-hq': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { ok: r.ok, d: await r.json().catch(() => ({})) }; };
    const step2 = () => {
      document.getElementById('si-box').innerHTML = `<p class="lead" style="margin:6px 0 22px">We sent a 6-digit code to <b class="b">${esc(email)}</b>. It works for 10 minutes.</p>
        <div style="text-align:left"><div class="field"><label>Code</label><input class="inp" id="si-code" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="6-digit code"></div></div>
        <div class="err" id="si-err"></div>
        <button class="btn pri" data-act="mcSign" style="width:100%;height:46px;border-radius:23px;font-size:15px">Sign in</button>
        <p class="g2 sm" style="margin-top:14px"><a data-act="mcResend">Send a new code</a> · <a data-act="mcBack">Use a different email</a></p>`;
      const c = document.getElementById('si-code'); c.focus(); c.addEventListener('keydown', e => { if (e.key === 'Enter') S.acts.mcSign(); });
      c.addEventListener('input', () => { if (c.value.replace(/\D/g, '').length === 6) S.acts.mcSign(); });
    };
    S.acts.mcSend = async () => {
      email = val('si-email').trim(); if (!email) return err('Enter your email');
      const r = await post('/api/signin/code', { email }); if (!r.ok) return err(r.d.error || 'Could not send the code');
      step2();
    };
    S.acts.mcResend = async () => { const r = await post('/api/signin/code', { email }); err(r.ok ? 'New code sent.' : (r.d.error || 'Could not send the code')); };
    S.acts.mcBack = () => render();
    S.acts.mcSign = async () => {
      const code = val('si-code').replace(/\D/g, ''); if (code.length !== 6) return err('Type the 6-digit code');
      const r = await post('/api/signin', { email, code }); if (!r.ok) return err(r.d.error || 'Could not sign in');
      hqSplash(); document.getElementById('obl-style')?.remove(); S.me = null; history.replaceState(null, '', '#/today'); render();
    };
    setTimeout(() => { const e = document.getElementById('si-email'); e?.focus(); e?.addEventListener('keydown', ev => { if (ev.key === 'Enter') S.acts.mcSend(); }); });
    return wrap(`<h1 style="font-size:28px">OkayBridge HQ</h1><div id="si-box"><p class="lead" style="margin:6px 0 28px">Sign in with your email. We'll send you a code.</p>
      <div style="text-align:left"><div class="field"><label>Email</label><input class="inp" id="si-email" type="email" autocomplete="username" placeholder="you@example.com"></div></div>
      <div class="err" id="si-err"></div>
      <button class="btn pri" data-act="mcSend" style="width:100%;height:46px;border-radius:23px;font-size:15px">Send code</button></div>`);
  }
  if (S.access) return wrap(S.access.notTeam
    ? `<h1 style="font-size:26px">Not on the HQ team yet</h1><p class="lead" style="margin:8px 0 22px">${esc(S.access.email)} signed in, but isn't a member of OkayBridge HQ. Ask the owner to add you.</p>
       <a class="btn" style="width:100%;height:44px;border-radius:22px" href="/cdn-cgi/access/logout">Use a different email</a>`
    : `<h1 style="font-size:26px">OkayBridge HQ</h1><p class="lead" style="margin:8px 0 22px">Your sign-in has ended. Open HQ again to get a new email code.</p>
       <a class="btn pri" style="width:100%;height:44px;border-radius:22px" href="/">Sign in again</a>`);
  S.acts.signin = async () => {
    const r = await fetch('/api/signin', { method: 'POST', headers: { 'x-hq': '1', 'content-type': 'application/json' }, body: JSON.stringify({ email: val('si-email'), code: val('si-code') }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { document.getElementById('si-err').textContent = d.error || 'Could not sign in'; return; }
    hqSplash(); document.getElementById('obl-style')?.remove(); S.me = null; history.replaceState(null, '', '#/today'); render();
  };
  setTimeout(() => { document.getElementById('si-email')?.focus(); document.getElementById('si-code')?.addEventListener('keydown', e => { if (e.key === 'Enter') S.acts.signin(); }); });
  return wrap(`<h1 style="font-size:28px">OkayBridge HQ</h1><p class="lead" style="margin:6px 0 28px">Sign in with your company account.</p>
    ${S.dev ? `<div style="text-align:left"><div class="field"><label>Work email</label><input class="inp" id="si-email" type="email" autocomplete="username" placeholder="you@okaybridge.com"></div>
      <div class="field"><label>2-step code</label><input class="inp" id="si-code" inputmode="numeric" autocomplete="one-time-code" placeholder="6-digit code from Google Authenticator"></div></div>
      <div class="err" id="si-err"></div>
      <button class="btn pri" data-act="signin" style="width:100%;height:46px;border-radius:23px;font-size:15px">Sign in</button>
      <p class="g2 sm" style="margin-top:14px">Developer computer · Google sign-in turns on at hq.okaybridge.com</p>`
    : `<a class="btn pri" style="width:100%;height:46px;border-radius:23px;font-size:15px;gap:10px" href="/auth/google">${google}Continue with Google</a>
      <p class="g2 sm" style="margin-top:16px">Only @okaybridge.com accounts. 2-step code needed every time.</p>`}
    <p class="sm" style="margin-top:36px;color:var(--g1)">Lost your phone? Type a recovery code in place of the 2-step code.</p>`);
}

/** Invite link: add HQ to your phone's authenticator, type the code it shows, save your recovery codes. */
export async function join(token) {
  const r = await fetch('/api/invite/' + encodeURIComponent(token)); const d = await r.json().catch(() => ({}));
  if (!r.ok) return wrap(`<h1 style="font-size:26px">Link not valid</h1><p class="lead" style="margin-top:8px">${esc(d.error || 'Ask the owner for a new invite.')}</p>`);
  S.acts.joinDone = async () => {
    const x = await fetch('/api/invite/' + encodeURIComponent(token), { method: 'POST', headers: { 'x-hq': '1', 'content-type': 'application/json' }, body: JSON.stringify({ secret: d.secret, code: val('jn-code') }) });
    const y = await x.json().catch(() => ({}));
    if (!x.ok) { document.getElementById('jn-err').textContent = y.error || 'Try again'; return; }
    document.getElementById('root').innerHTML = wrap(`<h1 style="font-size:26px">You're in</h1><p class="lead" style="margin:8px 0 6px">Write these 10 recovery codes on paper and keep them at home. Each works once if you lose your phone.</p>
      <div class="codes">${y.codes.map(c => `<span>${esc(c)}</span>`).join('')}</div>
      <button class="btn pri" data-go="#/today" style="width:100%;height:44px;border-radius:22px">I've saved them — open HQ</button>`);
    S.me = null;
  };
  return wrap(`<h1 style="font-size:26px">Welcome, ${esc(d.name)}</h1><p class="lead" style="margin:6px 0 20px">${esc(d.email)} · ${esc(d.role)}</p>
    <div class="card" style="padding:20px;text-align:left">
      <p style="margin-bottom:12px"><b class="b">1.</b> Open Google Authenticator on your phone → + → Scan a QR code.</p>
      <div style="text-align:center"><img src="${d.qr}" width="200" height="200" alt="QR code"></div>
      <p class="g sm" style="margin:8px 0 14px;text-align:center">Can't scan? Type this key: <span style="font-family:ui-monospace,monospace">${esc(d.secret.match(/.{1,4}/g).join(' '))}</span></p>
      <p style="margin-bottom:8px"><b class="b">2.</b> Type the 6-digit code it shows.</p>
      <input class="inp" id="jn-code" inputmode="numeric" maxlength="6" placeholder="6-digit code"><div class="err" id="jn-err"></div>
      <button class="btn pri" data-act="joinDone" style="width:100%;margin-top:10px">Finish</button></div>`);
}

/* ---------- email + password: the same page as okaybridge.com/login (one company, one login look) ---------- */
const OBL_CSS = `
.obl{position:fixed;inset:0;overflow:auto;background:#fff;color:#17191c;font-family:'DM Sans',system-ui,sans-serif;-webkit-font-smoothing:antialiased;z-index:50}
.obl *{box-sizing:border-box}.obl a{color:#17191c;cursor:pointer;text-decoration:underline;text-underline-offset:3px}.obl .brand,.obl .foot a{text-decoration:none}.obl p{margin:0}
.obl .page{min-height:100vh;display:flex}
.obl .left{flex:1 1 520px;min-width:0;display:flex;flex-direction:column;padding:40px 56px}
.obl .brand{display:inline-flex;align-items:center;gap:10px;text-decoration:none}
.obl .brand span{font-family:'Switzer',sans-serif;font-weight:600;font-size:19px;letter-spacing:-.02em;color:#1D1D1F}
.obl .center{flex:1;display:flex;align-items:center;padding:40px 0}
.obl .form{width:100%;max-width:380px;display:flex;flex-direction:column;gap:20px}
.obl h1{margin:0 0 4px;font-family:'Manrope',sans-serif;font-weight:700;font-size:34px;letter-spacing:-.025em;line-height:1.15}
.obl .sub{margin:-12px 0 4px;font-size:15px;line-height:1.5;color:#62666b}
.obl label{display:block;margin:0;font-size:14px;font-weight:500;color:#17191c}
.obl .stack{display:flex;flex-direction:column;gap:8px}
.obl .lrow{display:flex;justify-content:space-between;align-items:baseline}.obl .lrow a{font-size:14px;font-weight:500}
.obl .fld{display:flex;height:52px;border-radius:14px;border:1px solid rgb(23 25 28/.16);overflow:hidden;transition:border-color .15s,box-shadow .15s}
.obl .fld:focus-within{border-color:#25a86a;box-shadow:0 0 0 3px rgb(37 168 106/.18)}
.obl .fld input{flex:1;min-width:0;border:0;padding:0 14px;font:500 17px 'DM Sans',sans-serif;color:#17191c;outline:none;background:transparent}
.obl .eye{border:0;background:transparent;padding:0 14px;font:500 14px 'DM Sans',sans-serif;color:#62666b;cursor:pointer;min-width:64px}
.obl .msg{margin:0;font-size:14px;line-height:1.45;color:#9c3726;min-height:0}.obl .msg.ok{color:#1d7a4f}
.obl .note{margin:0;font-size:14px;line-height:1.45;color:#62666b}
.obl .btn{height:52px;border-radius:999px;font:600 16px 'DM Sans',sans-serif;cursor:pointer;display:flex;align-items:center;justify-content:center;border:0;background:#17191c;color:#fff;transition:transform .15s ease-out,background .15s}
.obl .btn:hover{background:#000}.obl .btn:active{transform:scale(.97)}.obl .btn[disabled]{opacity:.6;cursor:default}
.obl .foot{display:flex;gap:20px;font-size:13px;color:#62666b}.obl .foot a{color:#62666b;text-decoration:none}
.obl .right{flex:1 1 560px;min-width:0;margin:16px;border-radius:28px;background:#f2f4f1;display:flex;flex-direction:column;justify-content:center;align-items:center;padding:56px 40px;gap:36px}
.obl .hq{width:420px;border-radius:20px;background:#0f1a2e;color:#e8edf6;padding:18px;box-shadow:0 2px 4px rgb(32 40 34/.08),0 28px 70px rgb(32 40 34/.2);font-family:'DM Sans',sans-serif}
.obl .hq .hd{display:flex;align-items:center;justify-content:space-between;font-size:13px;color:#93a3bd}.obl .hq .hd b{color:#e8edf6;font-size:14px}
.obl .hq .kp{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:14px 0}
.obl .hq .kp div{background:#17243d;border-radius:12px;padding:10px 12px}.obl .hq .kp small{display:block;font-size:11px;color:#93a3bd}.obl .hq .kp b{font-size:20px;font-variant-numeric:tabular-nums}
.obl .hq .rw{display:flex;align-items:center;gap:10px;padding:10px 4px;border-top:1px solid rgb(255 255 255/.07);font-size:13px}
.obl .hq .rw i{width:8px;height:8px;border-radius:50%;background:#3ccf8e}.obl .hq .rw i.off{background:#5b6b86}
.obl .hq .rw span{flex:1}.obl .hq .rw small{color:#93a3bd}
.obl .tag{margin:0;max-width:380px;text-align:center;font-family:'Manrope',sans-serif;font-weight:600;font-size:20px;line-height:1.35;letter-spacing:-.01em;text-wrap:balance}
@media (max-width:960px){.obl .right{display:none}.obl .left{padding:28px 24px}.obl .form{max-width:440px}.obl h1{font-size:30px}}`;
const OBL_LOGO = `<svg width="32" height="32" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="16" fill="#1D1D1F"/><path d="M14 42 C 22 20, 42 20, 50 42" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/></svg>`;

function passwordScreen() {
  const msg = (t, ok) => { const e = document.getElementById('si-err'); if (!e) return; e.textContent = t || ''; e.hidden = !t; e.className = 'msg' + (ok ? ' ok' : ''); };
  const err = t => msg(t);
  const post = async (url, body) => { const r = await fetch(url, { method: 'POST', headers: { 'x-hq': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { ok: r.ok, d: await r.json().catch(() => ({})) }; };
  const box = html => { document.getElementById('si-box').innerHTML = html; };
  const enter = (id, act) => document.getElementById(id)?.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); S.acts[act](); } });
  const busy = (on, label) => { const b = document.querySelector('.obl .btn'); if (b) { b.disabled = on; if (label) b.textContent = label; } };
  const pwField = (id, ac) => `<div class="fld"><input id="${id}" type="password" autocomplete="${ac}"><button class="eye" type="button" data-act="pwEye" data-for="${id}">Show</button></div>`;
  S.acts.pwEye = el => { const i = document.getElementById(el.dataset.for); const show = i.type === 'password'; i.type = show ? 'text' : 'password'; el.textContent = show ? 'Hide' : 'Show'; i.focus(); };
  let email = '';
  const login = () => {
    box(`<h1>Log in</h1><p class="sub">OkayBridge HQ — for the OkayBridge team.</p>
      <div class="stack"><label for="si-email">Email or user ID</label><div class="fld"><input id="si-email" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" value="${esc(email)}"></div></div>
      <div class="stack"><div class="lrow"><label for="si-pw">Password</label><a data-act="pwForgot">Forgot password?</a></div>${pwField('si-pw', 'current-password')}
        <p class="msg" id="si-err" role="alert" hidden></p></div>
      <button class="btn" type="button" data-act="pwSign">Log in</button>
      <p class="note" style="text-align:center">First time here? <a data-act="pwFirst" style="font-weight:600">Set your password</a></p>
      <p class="note">Trouble logging in? <a href="mailto:support@okaybridge.com">support@okaybridge.com</a></p>`);
    setTimeout(() => { document.getElementById(email ? 'si-pw' : 'si-email')?.focus(); enter('si-pw', 'pwSign'); enter('si-email', 'pwSign'); });
  };
  const setStart = (title, sub) => {
    box(`<h1>${title}</h1><p class="sub">${sub}</p>
      <div class="stack"><label for="si-email">Email</label><div class="fld"><input id="si-email" type="email" autocomplete="username" value="${esc(email)}"></div>
        <p class="msg" id="si-err" role="alert" hidden></p></div>
      <button class="btn" type="button" data-act="pwSend">Email me a code</button>
      <p class="note" style="text-align:center"><a data-act="pwBack">Back to log in</a></p>`);
    setTimeout(() => { document.getElementById('si-email')?.focus(); enter('si-email', 'pwSend'); });
  };
  const setFinish = () => {
    box(`<h1>Check your email</h1><p class="sub">We sent a 6-digit code to <b>${esc(email)}</b> from noreply@okaybridge.com. It works for 10 minutes.</p>
      <div class="stack"><label for="sp-code">Code</label><div class="fld"><input id="sp-code" inputmode="numeric" maxlength="6" autocomplete="one-time-code"></div></div>
      <div class="stack"><label for="sp-pw">New password</label>${pwField('sp-pw', 'new-password')}<p class="note" style="font-size:13px">At least 10 characters.</p>
        <p class="msg" id="si-err" role="alert" hidden></p></div>
      <button class="btn" type="button" data-act="pwSave">Save and log in</button>
      <p class="note" style="text-align:center"><a data-act="pwSend">Send a new code</a> · <a data-act="pwBack">Back to log in</a></p>`);
    setTimeout(() => { document.getElementById('sp-code')?.focus(); enter('sp-pw', 'pwSave'); });
  };
  S.acts.pwSign = async () => {
    email = val('si-email').trim(); const password = val('si-pw');
    if (!email) return err('Enter your email or user ID.'); if (!password) return err('Enter your password.');
    busy(true, 'Logging in…'); const r = await post('/api/signin', { email, password });
    if (!r.ok) { busy(false, 'Log in'); return err(r.d.error || 'Could not log in. Try again.'); }
    hqSplash(); document.getElementById('obl-style')?.remove(); S.me = null; history.replaceState(null, '', '#/today'); render();
  };
  S.acts.pwForgot = () => { email = val('si-email').trim(); setStart('Reset password', 'We’ll email you a code to set a new password.'); };
  S.acts.pwFirst = () => { email = val('si-email').trim(); setStart('Set your password', 'We’ll email you a code to confirm it’s you.'); };
  S.acts.pwBack = () => login();
  S.acts.pwSend = async () => {
    const e = document.getElementById('si-email'); if (e) email = e.value.trim();
    if (!email) return err('Enter your email.');
    const onFinish = !!document.getElementById('sp-code'); const lbl = onFinish ? 'Save and log in' : 'Email me a code';
    if (onFinish) msg('Sending a new code…', true); busy(true, onFinish ? lbl : 'Sending…'); const r = await post('/api/signin/code', { email }); busy(false, lbl);
    if (!r.ok) return err(r.d.error || 'Could not send the code. Try again.');
    if (document.getElementById('sp-code')) msg('New code sent.', true); else setFinish();
  };
  S.acts.pwSave = async () => {
    const code = val('sp-code').replace(/\D/g, ''), password = val('sp-pw');
    if (code.length !== 6) return err('Type the 6-digit code from your email.');
    busy(true, 'Saving…'); const r = await post('/api/password/set', { email, code, password });
    if (!r.ok) { busy(false, 'Save and log in'); return err(r.d.error || 'Could not save. Try again.'); }
    hqSplash(); document.getElementById('obl-style')?.remove(); S.me = null; history.replaceState(null, '', '#/today'); render();
  };
  setTimeout(login);
  return `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@600;700&family=DM+Sans:wght@400;500;600&display=swap"><link rel="stylesheet" href="https://api.fontshare.com/v2/css?f[]=switzer@600&display=swap">
  <style id="obl-style">${OBL_CSS}</style>
  <div class="obl"><div class="page">
    <div class="left">
      <a class="brand" href="https://okaybridge.com" aria-label="OkayBridge home">${OBL_LOGO}<span>OkayBridge</span></a>
      <div class="center"><div class="form" id="si-box"></div></div>
      <div class="foot"><a href="https://okaybridge.com/privacy-policy">Privacy</a><a href="https://okaybridge.com/terms">Terms</a><span>© 2026 OkayBridge</span></div>
    </div>
    <div class="right" aria-hidden="true">
      <div class="hq">
        <div class="hd"><b>OkayBridge HQ</b><span>Today</span></div>
        <div class="kp"><div><small>Clinics live</small><b>12</b></div><div><small>This month</small><b>₹29,880</b></div><div><small>Open tickets</small><b>2</b></div></div>
        <div class="rw"><i></i><span>Smile Dental, Noida</span><small>online · 2 min</small></div>
        <div class="rw"><i></i><span>Aarna Skin Clinic</span><small>online · now</small></div>
        <div class="rw"><i class="off"></i><span>City Care OPD</span><small>last seen 1 h</small></div>
        <div class="rw"><i></i><span>Verma Child Clinic</span><small>update ready</small></div>
      </div>
      <p class="tag">One login for every OkayBridge product.</p>
    </div>
  </div></div>`;
}
