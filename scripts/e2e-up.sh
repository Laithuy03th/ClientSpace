#!/usr/bin/env bash
# Local only: rebuild, reseed a LOCAL database and start the production server on :3100 for Playwright.
set -e
cd "$(dirname "$0")/.."
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 3100 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id \$_.OwningProcess -Force }" 2>/dev/null || true
[ "$1" = "--no-build" ] || NEXT_DIST_DIR=.next-prod npx next build > .build.log 2>&1 || { tail -30 .build.log; exit 1; }
rm -rf .data/outbox
SEED_PASSWORD="${PASS:-local-only-pass-1}" npm run db:seed -- --reset > .seed.log 2>&1 || { tail -8 .seed.log; exit 1; }
APP_URL=http://localhost:3100 NEXT_DIST_DIR=.next-prod OIDC_ISSUER=http://localhost:3200 OIDC_CLIENT_ID=cs OIDC_CLIENT_SECRET=s OIDC_LABEL=SSO nohup npx next start -p 3100 > .start.log 2>&1 &
for i in $(seq 1 60); do curl -s http://localhost:3100/api/health >/dev/null && break; sleep 1; done
echo up
