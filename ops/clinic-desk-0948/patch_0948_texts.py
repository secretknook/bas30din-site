"""Clinic Desk 0.9.48 texts: patient messages reworded (approved by Alok, 1 Dec 2026)."""
import sys, os, shutil, re
root = sys.argv[1]
F = {k: os.path.join(root, 'src', v) for k, v in {'msg': 'whatsapp/messages.ts', 'q': 'domain/queue.ts', 'bill': 'domain/billing.ts', 'pa': 'domain/pa.ts', 'msgs': 'domain/msgs.ts'}.items()}
for f in F.values():
    if not os.path.exists(f + '.bak-0.9.48t'): shutil.copy(f, f + '.bak-0.9.48t')
def edit(k, old, new, must=True):
    s = open(F[k], encoding='utf8').read()
    if new in s: return
    if old not in s:
        assert not must, f'{k}: text not found: {old[:70]}'; return
    open(F[k], 'w', encoding='utf8').write(s.replace(old, new, 1))

# --- queue messages (token, your turn is close, your turn, doctor late / back) ---
s = open(F['msg'], encoding='utf8').read()
if '0.9.48 QT' not in s:
    i = s.index('export const QT = {'); j = s.index('\n};', i) + 3
    s = s[:i] + r'''// 0.9.48 QT: reworded 1 Dec 2026 (approved). Optional last argument = patient's first name.
const nm = (n?: string, hl = false) => n ? (hl ? `${n} ji, ` : `${n}, `) : '';
export const QT = {
  hl: {
    token: (tok: string, n: number, eta: string, name?: string) => `🎫 *${name ? name + ' ji, a' : 'A'}apka token number ${tok.replace('-', '')} hai.*\n\n${n ? `👥 Aapse pehle: *${n} ${n > 1 ? 'mareez' : 'mareez'}*\n\n⏳ Intezaar ka anumaanit samay: *${eta}*` : '⏩ *Agla number aapka hai.*'}\n\nAapko line mein khade rehne ki zaroorat nahi hai. Jahan aap aaraam se baith sakein, wahan baithiye. Aapki baari se pehle hum aapko yahin soochit kar denge.\n\nLive token dekhne ke liye neeche button dabaiye.`,
    live: 'Live token dekhein',
    two: (n: number, name?: string) => n <= 1 ? `${nm(name, true)}lagbhag 10 minute mein aapki baari aane wali hai.\nKripya waiting area mein aa jaiye.` : `${nm(name, true)}aapse pehle ab sirf *${n} mareez* hain.\nKripya clinic ki taraf aana shuru kar dijiye.`,
    turn: (c: string, name?: string, doc?: string) => `${nm(name, true)}aapki baari aa gayi hai.\nKripya *${c || 'cabin'}* mein padhaariye.${doc ? ` ${doc} aapka intezaar kar rahe hain.` : ''}`,
    back: (d: string) => `✅ *${d} clinic mein aa gaye hain.*\n\nOPD dobara shuru ho gayi hai. Aapki baari nazdeek aate hi hum aapko yahin message kar denge.`,
    moved: (line: string, eta: string) => `📢 *Ek zaroori soochna*\n\n${line}${eta ? `\n\n🕚 Aapki baari lagbhag *${eta}* aa sakti hai.` : ''}\n\nAapko clinic mein intezaar karne ki zaroorat nahi hai. Aapki baari nazdeek aate hi hum aapko yahin message kar denge.\n\nAapke dhairya aur sahyog ke liye dhanyavaad 🙏`,
  },
  en: {
    token: (tok: string, n: number, eta: string, name?: string) => `🎫 *${name ? name + ', y' : 'Y'}our token number is ${tok.replace('-', '')}.*\n\n${n ? `👥 Ahead of you: *${n} ${n > 1 ? 'patients' : 'patient'}*\n\n⏳ Estimated wait: *${eta}*` : '⏩ *You are next.*'}\n\nThere's no need to stand in line. Sit wherever you're comfortable, and we'll message you here before your turn.\n\nTap below to see the live token.`,
    live: 'See live token',
    two: (n: number, name?: string) => n <= 1 ? `${nm(name)}your turn will come in about 10 minutes.\nPlease come to the waiting area.` : `${nm(name)}only *${n} patients* are ahead of you now.\nPlease start making your way to the clinic.`,
    turn: (c: string, name?: string, doc?: string) => `${nm(name)}it's your turn now.\nPlease come to *${c || 'the cabin'}*.${doc ? ` ${doc} is ready to see you.` : ''}`,
    back: (d: string) => `✅ *${d} is back in the clinic.*\n\nConsultations have resumed. We'll message you here as your turn comes near.`,
    moved: (line: string, eta: string) => `📢 *An important update*\n\n${line}${eta ? `\n\n🕚 Your turn may now come at about *${eta}*.` : ''}\n\nThere's no need to wait at the clinic. We'll message you here as your turn comes near.\n\nThank you for your patience 🙏`,
  },
};''' + s[j:]
    open(F['msg'], 'w', encoding='utf8').write(s)
edit('msg', "if (status === 'late') return lg === 'en' ? `${doctor} is running about ${mins} minutes behind schedule today.` : `Aaj ${doctor} lagbhag ${mins} minute late chal rahe hain.`;",
     "if (status === 'late') return lg === 'en' ? `${doctor} will reach the OPD about *${mins} minutes late* today. We are sorry for the inconvenience.` : `Aaj *${doctor}* lagbhag *${mins} minute der se* OPD mein aayenge. Is asuvidha ke liye hum kshama chahte hain.`;")
# names in token / turn calls
edit('q', "QT[lg].token(it.token, n, etaText(ctx, q, n, lg))", "QT[lg].token(it.token, n, etaText(ctx, q, n, lg), String((it as any).name || '').trim().split(/\\s+/)[0] || '')")
edit('q', "QT[lg].turn(ctx.clinic.settings.cabin)", "QT[lg].turn(ctx.doctor?.room || ctx.clinic.settings.cabin, String((cur as any).name || '').trim().split(/\\s+/)[0] || '', ctx.doctor?.name || '')")
edit('q', "QT[lg].two(n)", "QT[lg].two(n, String((w as any).name || '').trim().split(/\\s+/)[0] || '')")

# --- bill ---
edit('bill', "? `🧾 *Payment received${was ? ' (revised bill)' : ''}, thank you!*\\n\\nDear ${visit.name}, ${rupees(total)} received by ${how}.\\n\\n🧾 *Invoice no:* ${bill.number}`",
     "? `🧾 *${String(visit.name).split(' ')[0]}, your bill is ready${was ? ' (revised)' : ''}*\\n\\n${ctx.clinic.name}\\nTotal: *${rupees(total)}* · paid by ${how} ✅\\nInvoice no: ${bill.number}\\n\\nTap below to view or download your bill.`")
edit('bill', ": `🧾 *Payment mil gaya${was ? ' (revised bill)' : ''}, dhanyavaad!*\\n\\n${visit.name} ji, ${rupees(total)} ${how} se mil gaye.\\n\\n🧾 *Invoice no:* ${bill.number}`",
     ": `🧾 *${String(visit.name).split(' ')[0]} ji, aapka bill taiyaar hai${was ? ' (revised)' : ''}*\\n\\n${ctx.clinic.name}\\nKul rashi: *${rupees(total)}* · ${how} se bhugtaan ✅\\nInvoice no: ${bill.number}\\n\\nBill dekhne ya download karne ke liye neeche button dabaiye.`")
edit('bill', "lg === 'en' ? 'View invoice' : 'Invoice dekhein', url, ctx.clinic.name), 'bill');", "lg === 'en' ? 'View bill' : 'Bill dekhein', url, ctx.clinic.name), 'bill');")

# --- reminder (evening before) + reply ---
edit('pa', "const txt = lg === 'en' ? `⏰ *Appointment reminder*\\n\\n${a.name}, you have an appointment with *${dn}* on *${when}*.\\n${L.clinic.name}${R.reply ? '\\n\\nReply *1* if you are coming, *2* to change the time.' : ''}`",
     "const fn = String(a.name || '').split(' ')[0]; const txt = lg === 'en' ? `Hello ${fn} 🙏\\n\\nA gentle reminder that you have an appointment ${aday === day ? 'today' : 'tomorrow'}. The details are below:\\n\\n👩‍⚕️ *${dn}*\\n📅 *${when}*\\n📍 ${L.clinic.name}${R.reply ? '\\n\\nPlease confirm whether you are coming.' : ''}`")
edit('pa', ": `⏰ *Appointment reminder*\\n\\n${a.name} ji, *${dn}* ke saath aapki booking *${when}* ki hai.\\n${L.clinic.name}${R.reply ? '\\n\\n*1* likhiye agar aa rahe hain, *2* samay badalne ke liye.' : ''}`;",
     ": `Namaste ${fn} ji 🙏\\n\\nAapko yaad dila dein ki ${aday === day ? 'aaj' : 'kal'} aapka appointment hai. Jaankari neeche di gayi hai:\\n\\n👩‍⚕️ *${dn}*\\n📅 *${when}*\\n📍 ${L.clinic.name}${R.reply ? '\\n\\nKripya confirm kijiye ki kya aap aa rahe hain.' : ''}`;")
edit('pa', "R.reply ? [['ay:' + a.id, lg === 'en' ? 'Coming' : 'Aa raha hoon'], ['ac:' + a.id, lg === 'en' ? 'Change time' : 'Samay badlo']] : undefined",
     "R.reply ? [['ay:' + a.id, lg === 'en' ? 'Confirm' : 'Confirm karein'], ['ac:' + a.id, lg === 'en' ? 'Reschedule' : 'Samay badlein'], ['ax:' + a.id, lg === 'en' ? 'Cancel' : 'Cancel karein']] : undefined")
edit('pa', "await queueOutbox(db, clinicId, [textTo(phone, `✅ Thank you, ${a.name}. See you on *${when}* with ${a.dname || ''}.\\n${L.clinic.name}`)]); }",
     "const fn = String(a.name || '').split(' ')[0]; const lgx = await langOf({ q: db, clinic: L.clinic } as any, phone);\n    await queueOutbox(db, clinicId, [textTo(phone, lgx === 'en' ? `Thank you, ${fn}.\\nPlease reach the clinic 10 minutes before your time (${when}). For any information, just message us here.` : `Dhanyavaad ${fn} ji.\\nKripya apne samay (${when}) se 10 minute pehle clinic pahunchein. Kisi bhi jaankari ke liye aap humein yahin message kar sakte hain.`)]); }")
# cancel button from the reminder (ax:<id>)
edit('pa', "const t = String(btn || text || '').trim().toLowerCase(); const yes = t === '1' || t.startsWith('ay:'); const chg = t === '2' || t.startsWith('ac:');\n  if (!yes && !chg) return false;",
     "const t = String(btn || text || '').trim().toLowerCase(); const yes = t === '1' || t.startsWith('ay:'); const chg = t === '2' || t.startsWith('ac:'); const cx = t.startsWith('ax:');\n  if (!yes && !chg && !cx) return false;")
edit('pa', "const id = /^a[yc]:/.test(t) ? t.slice(3) : '';", "const id = /^a[ycx]:/.test(t) ? t.slice(3) : '';")
edit('pa', "  if (yes) { await db.query('UPDATE appointments SET confirmed = true WHERE id = $1', [a.id]);",
     "  if (cx) { await db.query(`UPDATE appointments SET status = 'cancelled', status_at = now() WHERE id = $1`, [a.id]).catch(() => null);\n    const lgc = await langOf({ q: db, clinic: L.clinic } as any, phone); await queueOutbox(db, clinicId, [textTo(phone, lgc === 'en' ? `Your appointment on ${when} has been cancelled. Whenever you need us, just send Hi to book again.` : `${when} ka aapka appointment cancel kar diya gaya hai. Jab bhi zaroorat ho, dobara book karne ke liye Hi bhejiye.`)]); return true; }\n  if (yes) { await db.query('UPDATE appointments SET confirmed = true WHERE id = $1', [a.id]);")

# --- feedback (built-in text) ---
edit('msgs', "body: 'Dear {name}, thank you for visiting {clinic} today. How was your visit?', button: 'Good|Not happy'",
     "body: 'Namaste {name} ji 🙏\\n\\nUmeed hai ki aap ab pehle se behtar mehsoos kar rahe hain.\\n\\n{doctor} ke saath aapka visit kaisa raha? Aapki raay humein aur behtar seva dene mein madad karti hai.', button: 'Bahut achha|Behtar ho sakta tha'")
edit('msgs', "if (ask && (btn === 'review_0' || btn === 'review_1' || (!ask.reply && /^(good|not happy)$/.test(t)))) {", "if (ask && (btn === 'review_0' || btn === 'review_1' || (!ask.reply && /^(good|not happy|bahut achha|behtar ho sakta tha)$/.test(t)))) {")
edit('msgs', "const good = btn === 'review_0' || t === 'good';", "const good = btn === 'review_0' || t === 'good' || t === 'bahut achha';")
print('TEXTS-0948-OK')
