# 0.9.50: a Doctor added from HQ (or Staff) also becomes a real doctor in the doctor master, linked to the login.
import sys, re
p = sys.argv[1] + '/src/domain/users.ts'; s = open(p).read()
MARK = '/* 0950-doctor-row */'
if MARK in s: print('users.ts already patched'); sys.exit(0)
a = "    if (b.profile && typeof b.profile === 'object') await ctx.q.query('UPDATE users SET profile = $2 WHERE id = $1', [uid, JSON.stringify(cleanProfile(b.profile))]);"
assert a in s, 'anchor missing'
add = a + """
    """ + MARK + """ if (role === 'doctor') { const has = await ctx.q.one<any>('SELECT id FROM doctors WHERE clinic_id = $1 AND (user_id = $2 OR phone = $3)', [ctx.clinic.id, uid, ph]);
      if (has) await ctx.q.query('UPDATE doctors SET user_id = $2, name = $3, active = true WHERE id = $1', [has.id, uid, name]);
      else { const used = new Set(ctx.doctors.map((d: any) => d.prefix)); const pre = 'ABCDEFGHJKLMNPQRSTUVWXYZ'.split('').find(x => !used.has(x)) || 'Z';
        const fee = Number((ctx.clinic.settings as any)?.fee || 0);
        await ctx.q.query(`INSERT INTO doctors (id, clinic_id, name, prefix, sort, fees, week, branch_id, user_id, phone) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          ['d' + rid(8), ctx.clinic.id, name, pre, ctx.doctors.length, JSON.stringify({ new: fee, follow: 0, emergency: 0, freeDays: 0 }), JSON.stringify(ctx.doctors[0]?.week || {}), br && br !== ctx.branches[0]?.id ? br : null, uid, ph]); } }"""
s = s.replace(a, add, 1); open(p, 'w').write(s); print('users.ts patched')
