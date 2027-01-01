#!/usr/bin/env bash
# Development copy of CampusCircle, apart from the live data. Details: docs/DATABASE.md
#   sandbox.sh up             start it on http://localhost:3130, with demo people on the first start
#   sandbox.sh stop           stop it; its data stays
#   sandbox.sh fresh          delete its data and start again with demo people
#   sandbox.sh db <command>   run a db.py command (migrate, setup, demo-dates, ...) on the sandbox
#   sandbox.sh psql           SQL prompt
#   sandbox.sh status | logs [service]
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

export SANDBOX_JWT_SECRET="sandbox-only-secret-of-at-least-32-characters"
# The admin key for the sandbox's own sign-in service: a token signed with the line above
SANDBOX_SERVICE_KEY="$(python3 - <<'PY'
import base64, hashlib, hmac, json, os
b64 = lambda raw: base64.urlsafe_b64encode(raw).rstrip(b"=")
body = b".".join(b64(json.dumps(part).encode()) for part in (
    {"alg": "HS256", "typ": "JWT"}, {"role": "service_role", "iss": "sandbox", "iat": 1700000000, "exp": 4102444800}))
print((body + b"." + b64(hmac.new(os.environ["SANDBOX_JWT_SECRET"].encode(), body, hashlib.sha256).digest())).decode())
PY
)"
export SANDBOX_SERVICE_KEY

# --env-file /dev/null: Compose would otherwise read the live settings in .env
compose() { docker compose --env-file /dev/null --project-directory . -f infra/sandbox/docker-compose.yml "$@"; }

# The scripts fill gaps from .env, so every setting that points somewhere is given here
on_sandbox() {
  env SUPABASE_URL=http://localhost:3132 SUPABASE_ANON_KEY=sandbox SUPABASE_SERVICE_ROLE_KEY="$SANDBOX_SERVICE_KEY" \
    SUPABASE_DB_HOST=localhost SUPABASE_DB_PORT=3133 SUPABASE_DB_NAME=postgres SUPABASE_DB_USER=postgres \
    SUPABASE_DB_PASSWORD=sandbox SUPABASE_DB_SSLMODE=disable \
    CAMPUS_FILES_VOLUME=campus-circle-sandbox_files CAMPUS_BACKUP_DIR="$PWD/database/backup/sandbox" \
    SUPER_ADMIN_EMAIL=superadmin@campuscircle.com SUPER_ADMIN_PASSWORD=sandbox-password "$@"
}

wait_for() {
  for _ in $(seq 90); do curl -fs -o /dev/null "$1" && return; sleep 2; done
  echo "No answer from $1. See: $0 logs"; exit 1
}

up() {
  [ -f .env ] || cp .env.example .env # the scripts want the file; the sandbox uses nothing from it
  compose up -d --build
  wait_for http://localhost:3132/auth/v1/health
  # Filled only once: later starts keep whatever is in it
  if ! docker exec campus-sandbox-db psql -qXAt -U postgres -c "SELECT 1 FROM public.super_admins LIMIT 1" 2>/dev/null | grep -q 1; then
    on_sandbox ./infra/scripts/run.sh db setup
  fi
  wait_for http://localhost:3131/api
  echo "Starting the web app (about a minute the first time)..."
  wait_for http://localhost:3130
  echo "Sandbox: http://localhost:3130 (backend http://localhost:3131)"
  echo "Demo people are on its Help page. Super admin: superadmin@campuscircle.com / sandbox-password"
}

case "${1:-}" in
  up) up ;;
  stop) compose down ;;
  fresh) compose down -v; up ;;
  db) shift; on_sandbox ./infra/scripts/run.sh db "$@" ;;
  psql) docker exec -it campus-sandbox-db psql -U postgres ;;
  status) compose ps ;;
  logs) shift; compose logs --tail 100 "$@" ;;
  *) sed -n '2,9p' "$0"; exit 1 ;;
esac
