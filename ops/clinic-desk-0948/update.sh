#!/bin/bash
# Clinic Desk 0.9.51 — reel-style doctor carousel + Book Dr. X, 10 doctors' photos, map pin per branch, token by booking order, confirm + location only (Receipt on tap)
# Clinic Desk 0.9.50 — reel-style form: services from doctors' specialities, branch cards with area + address,
# doctors filtered by service and branch, HQ "Add person · Doctor" creates a real doctor, Dr. Neha's photo.
set -e
D=/opt/clinicdesk/app
B=https://raw.githubusercontent.com/secretknook/bas30din-site/92363a9fb0dbd803f139aed878aa7ec090da9c32/ops/clinic-desk-0948
T=$(date +%H%M%S)
cp $D/src/domain/waflow.ts /root/waflow.ts.before-0952-$T; cp $D/src/domain/users.ts /root/users.ts.before-0952-$T
curl -fsSL "$B/waflow.ts" -o $D/src/domain/waflow.ts
mkdir -p $D/fonts; for f in Inter-Regular.otf Inter-SemiBold.otf; do curl -fsSL "$B/fonts/$f" -o "$D/fonts/$f"; done; chmod 644 $D/fonts/*
curl -fsSL "$B/patch_0950.py" -o /tmp/patch_0950.py && python3 /tmp/patch_0950.py $D
cp $D/src/domain/state.ts /root/state.ts.before-0952-$T; cp $D/src/api/desk.ts /root/desk.ts.before-0952-$T; cp $D/src/domain/actions.ts /root/actions.ts.before-0952-$T
curl -fsSL "$B/patch_0952.py" -o /tmp/patch_0952.py && python3 /tmp/patch_0952.py $D
curl -fsSL "$B/patch_0952b.py" -o /tmp/patch_0952b.py && python3 /tmp/patch_0952b.py $D
cp $D/src/domain/msgs.ts /root/msgs.ts.before-0953-$T
curl -fsSL "$B/041_chat_hidden.sql" -o $D/src/db/migrations/041_chat_hidden.sql
curl -fsSL "$B/patch_0953.py" -o /tmp/patch_0953.py && python3 /tmp/patch_0953.py $D
curl -fsSL "$B/patch_0954.py" -o /tmp/patch_0954.py && python3 /tmp/patch_0954.py $D
curl -fsSL "$B/patch_0955.py" -o /tmp/patch_0955.py && python3 /tmp/patch_0955.py $D
cp $D/src/server.ts /root/server.ts.before-0956-$T
curl -fsSL "$B/patch_0956.py" -o /tmp/patch_0956.py && python3 /tmp/patch_0956.py $D
for f in $(curl -fsSL "$B/desk/files.txt"); do curl -fsSL "$B/desk/$f" -o "/tmp/desk_$f"; done
cp $D/web/desktop/index.html /root/desk-index.before-0952-$T 2>/dev/null || true
for f in $(curl -fsSL "$B/desk/files.txt"); do case "$f" in index.html) cp /tmp/desk_$f $D/web/desktop/index.html;; index.src.html) cp /tmp/desk_$f $D/web/desktop/index.src.html;; homes37.js) cp /tmp/desk_$f $D/web/desktop/js/screens/homes37.js;; app.js) cp /tmp/desk_$f $D/web/desktop/js/app.js;; util.js) cp /tmp/desk_$f $D/web/desktop/js/util.js;; msgs.js) cp /tmp/desk_$f $D/web/desktop/js/screens/msgs.js;; home.js) cp /tmp/desk_$f $D/web/desktop/js/screens/home.js;; doctors.js) cp /tmp/desk_$f $D/web/desktop/js/screens/doctors.js;; rolemenu.js) cp /tmp/desk_$f $D/web/desktop/js/rolemenu.js;; *) cp /tmp/desk_$f $D/web/desktop/dist/$f;; esac; done
chown -R clinicdesk:clinicdesk $D/web 2>/dev/null || true
echo "1/3 files updated"
python3 - <<'PY'
import json; p='/etc/clinicdesk-flow.json'; c=json.load(open(p)); x=c.get('1394251400445717')
if x:
  m=x.setdefault('media',{}); IB='https://raw.githubusercontent.com/secretknook/bas30din-site/6bd166a454b18fb0db8c5fd34de52c49e259142c/ops/clinic-server/img/okaybridge/'
  av=m.setdefault('avatar',{}); ph=m.setdefault('photo_doc',{})
  av['Dr. Neha Verma']='doc_avatar.png'; ph['Dr. Neha Verma']='doc1.jpg'
  for n,k in [('Dr. Rohan Kulkarni','kulkarni'),('Dr. Arjun Mehta','arjun'),('Dr. Priya Nair','priya'),('Dr. H.C. Gupta','gupta'),('Dr. Imran Qureshi','imran'),('Dr. Ananya Bose','ananya'),('Dr. Rohit Saxena','rohit'),('Dr. Aditya Bansal','aditya'),('Dr. Varun Khurana','varun')]: av[n]=IB+'av_'+k+'.png'; ph[n]=IB+'card_'+k+'.jpg'
  av.pop('*',None); ph.pop('*',None)
  x['geoBr']={'Rajouri Garden':[28.6469,77.1203],'Noida Sector 62':[28.6270,77.3727],'Gurugram Sector 29':[28.4685,77.0640]}
  json.dump(c,open(p,'w'),indent=1); print('2/3 doctor photos set')
else: print('2/3 WARNING: number not in flow config')
PY
chown -R clinicdesk:clinicdesk $D/src $D/fonts 2>/dev/null || true
systemctl restart clinicdesk.service; sleep 20
curl -s localhost:8090/wa-flow-pub | head -1 | grep -q 'BEGIN PUBLIC KEY' && echo "3/3 Clinic Desk restarted, front desk live" || echo "3/3 WARNING: check journalctl -u clinicdesk -n 50"
# HQ (same server): clinics on Clinic Desk online show Online; logo screen instead of a blank page
H=/opt/okaybridge/app; HB=https://raw.githubusercontent.com/secretknook/bas30din-site/92363a9fb0dbd803f139aed878aa7ec090da9c32/ops/hq-update
if [ -d $H ]; then cp $H/src/domain/views.ts /root/hq-views.ts.before-$T; cp $H/web/index.html /root/hq-index.html.before-$T
  curl -fsSL $HB/desk.ts -o $H/src/domain/desk.ts && curl -fsSL $HB/views.ts -o $H/src/domain/views.ts && curl -fsSL $HB/index.html -o $H/web/index.html
  chown -R hq:hq $H/src $H/web 2>/dev/null || true; systemctl restart okaybridge-hq; sleep 6; systemctl is-active -q okaybridge-hq && echo "HQ updated and running" || echo "WARNING: HQ did not start - journalctl -u okaybridge-hq -n 50"; fi
echo UPDATE-0960-DONE
