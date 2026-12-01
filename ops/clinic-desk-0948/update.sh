#!/bin/bash
# Clinic Desk 0.9.50 — reel-style form: services from doctors' specialities, branch cards with area + address,
# doctors filtered by service and branch, HQ "Add person · Doctor" creates a real doctor, Dr. Neha's photo.
set -e
D=/opt/clinicdesk/app
B=https://raw.githubusercontent.com/secretknook/bas30din-site/30fc9b75446f7685ffce752e1fa524f8cfb80c99/ops/clinic-desk-0948
T=$(date +%H%M%S)
cp $D/src/domain/waflow.ts /root/waflow.ts.before-0950-$T; cp $D/src/domain/users.ts /root/users.ts.before-0950-$T
curl -fsSL "$B/waflow.ts" -o $D/src/domain/waflow.ts
mkdir -p $D/fonts; for f in Inter-Regular.otf Inter-SemiBold.otf; do curl -fsSL "$B/fonts/$f" -o "$D/fonts/$f"; done; chmod 644 $D/fonts/*
curl -fsSL "$B/patch_0950.py" -o /tmp/patch_0950.py && python3 /tmp/patch_0950.py $D
echo "1/3 files updated"
python3 - <<'PY'
import json; p='/etc/clinicdesk-flow.json'; c=json.load(open(p)); x=c.get('1394251400445717')
if x:
  m=x.setdefault('media',{}); IB='https://raw.githubusercontent.com/secretknook/bas30din-site/30fc9b75446f7685ffce752e1fa524f8cfb80c99/ops/clinic-server/img/okaybridge/'
  av=m.setdefault('avatar',{}); ph=m.setdefault('photo_doc',{})
  av['Dr. Neha Verma']='doc_avatar.png'; ph['Dr. Neha Verma']='doc1.jpg'
  for n,k in [('Dr. Rohan Kulkarni','kulkarni'),('Dr. Arjun Mehta','arjun'),('Dr. Priya Nair','priya')]: av[n]=IB+'av_'+k+'.png'; ph[n]=IB+'card_'+k+'.jpg'
  av.pop('*',None); ph.pop('*',None)
  json.dump(c,open(p,'w'),indent=1); print('2/3 doctor photos set')
else: print('2/3 WARNING: number not in flow config')
PY
chown -R clinicdesk:clinicdesk $D/src $D/fonts 2>/dev/null || true
systemctl restart clinicdesk.service; sleep 20
curl -s localhost:8090/wa-flow-pub | head -1 | grep -q 'BEGIN PUBLIC KEY' && echo "3/3 Clinic Desk restarted, front desk live" || echo "3/3 WARNING: check journalctl -u clinicdesk -n 50"
echo UPDATE-0950-DONE
