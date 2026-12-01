#!/bin/bash
# Clinic Desk 0.9.48 — WhatsApp front desk v2 (welcome card, live booking form, confirmed card + PDF, new message wording)
set -e
D=/opt/clinicdesk/app
B=https://raw.githubusercontent.com/secretknook/bas30din-site/ba1567249e876a7604cbf8c40b1b9655946caee4/ops/clinic-desk-0948
W=/tmp/cd0948; rm -rf $W; mkdir -p $W; cd $W
for f in waflow.ts patch_0948.py patch_0948_texts.py flow.json; do curl -fsSL "$B/$f" -o "$f"; done
echo "1/6 files downloaded"
tar czf /root/clinicdesk-before-0948-$(date +%Y%m%d-%H%M%S).tgz -C $D src package.json
echo "2/6 backup saved in /root"
cp $W/waflow.ts $D/src/domain/waflow.ts
python3 $W/patch_0948.py $D
python3 $W/patch_0948_texts.py $D
echo "3/6 code patched"
cd $D && npm i @resvg/resvg-js@2 --no-audit --no-fund >/dev/null 2>&1 && echo "4/6 picture maker installed"
(apt-get install -y fonts-inter >/dev/null 2>&1 || apt-get install -y fonts-dejavu-core >/dev/null 2>&1) || true
SVC=$(systemctl list-units --type=service --all --no-legend | grep -io 'clinic[a-z0-9_-]*\.service' | head -1)
U=$(systemctl show -p User --value "$SVC" 2>/dev/null || true)
[ -f /etc/clinicdesk-flow.pem ] || openssl genrsa -out /etc/clinicdesk-flow.pem 2048 2>/dev/null
chmod 600 /etc/clinicdesk-flow.pem; [ -n "$U" ] && chown "$U" /etc/clinicdesk-flow.pem
cp $W/flow.json /etc/clinicdesk-flow.json; chmod 644 /etc/clinicdesk-flow.json
echo "5/6 form key ready (service: $SVC, user: ${U:-root})"
systemctl restart "$SVC"; sleep 20
P=$(grep -E '^PORT=' /etc/clinicdesk.env 2>/dev/null | cut -d= -f2); P=${P:-8090}
curl -s "localhost:$P/wa-flow-pub" | head -1 | grep -q 'BEGIN PUBLIC KEY' && echo "6/6 Clinic Desk restarted and the form endpoint is live" || echo "6/6 WARNING: restarted but endpoint check failed (check: journalctl -u $SVC -n 50)"
echo DEPLOY-0948-DONE
