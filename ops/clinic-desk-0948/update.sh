#!/bin/bash
# Clinic Desk 0.9.49 — front desk fixes after Alok's first phone test (shorter welcome, simple buttons, dates, icons, token A1, fonts)
set -e
D=/opt/clinicdesk/app
B=https://raw.githubusercontent.com/secretknook/bas30din-site/c27febbe7adff544d1941048db63910c66ad7eff/ops/clinic-desk-0948
cp $D/src/domain/waflow.ts /root/waflow.ts.before-0949-$(date +%H%M%S)
curl -fsSL "$B/waflow.ts" -o $D/src/domain/waflow.ts
mkdir -p $D/fonts; for f in Inter-Regular.otf Inter-SemiBold.otf; do curl -fsSL "$B/fonts/$f" -o "$D/fonts/$f"; done; chmod 644 $D/fonts/*
echo "1/2 files updated"
systemctl restart clinicdesk.service; sleep 20
curl -s localhost:8090/wa-flow-pub | head -1 | grep -q 'BEGIN PUBLIC KEY' && echo "2/2 Clinic Desk restarted, front desk live" || echo "2/2 WARNING: check journalctl -u clinicdesk -n 50"
echo UPDATE-0949-DONE
