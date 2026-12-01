#!/usr/bin/env bash
# Local only: rebuild, reseed a LOCAL database and start the production server on :3100 for Playwright.
set -e
cd "$(dirname "$0")/.."
# .env may point at Atlas and Cloudinary: tests always use the local database and local media.
export MONGODB_URI="mongodb://127.0.0.1:${LOCAL_MONGO_PORT:-27027}/?replicaSet=rs0" MONGODB_DB_NAME=${E2E_DB:-clientspace} MEDIA_PROVIDER=local APP_ENV=local EMAIL_PROVIDER=dev_outbox MEDIA_RAW_ENABLED=true
case " $* " in *" --cloudinary "*) export MEDIA_PROVIDER=cloudinary CLOUDINARY_FOLDER=clientspace/dev/_e2e;; esac # opt-in, see tests/e2e/cloudinary.spec.ts
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 3100 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id \$_.OwningProcess -Force }" 2>/dev/null || true
case " $* " in *" --no-build "*) ;; *) NEXT_DIST_DIR=.next-prod npx next build > .build.log 2>&1 || { tail -30 .build.log; exit 1; } ;; esac
rm -rf .data/outbox
case " $* " in *" --no-seed "*) ;; *) SEED_PASSWORD="${PASS:-local-only-pass-1}" npm run db:seed -- --reset > .seed.log 2>&1 || { tail -8 .seed.log; exit 1; } ;; esac
APP_URL=http://localhost:3100 NEXT_DIST_DIR=.next-prod OIDC_ISSUER=http://localhost:3200 OIDC_CLIENT_ID=cs OIDC_CLIENT_SECRET=s OIDC_LABEL=SSO nohup npx next start -p 3100 > .start.log 2>&1 &
for i in $(seq 1 60); do curl -s http://localhost:3100/api/health >/dev/null && break; sleep 1; done
echo up
