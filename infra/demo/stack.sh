#!/usr/bin/env bash
# A private copy of CampusCircle for filming the demo videos: own database, own stand-in sign-in.
# It never reads .env and never touches the real Supabase project.
#   infra/demo/stack.sh up | reseed | down
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
NET=cc-demo DB=cc-demo-db AUTH=cc-demo-auth API=cc-demo-api PORT=3191
psql() { docker exec -i "$DB" psql -q -v ON_ERROR_STOP=1 -U postgres "$@" >/dev/null; }

down() { docker rm -f "$API" "$AUTH" "$DB" >/dev/null 2>&1 || true; docker network rm "$NET" >/dev/null 2>&1 || true; }

case "${1:-}" in
  up)
    down
    IMAGE="$(docker compose -f infra/docker-compose.yml --project-directory . config --images backend 2>/dev/null | grep backend | head -1)"
    docker network create "$NET" >/dev/null
    docker run -d --name "$DB" --network "$NET" -e POSTGRES_PASSWORD=demo postgres:17-alpine >/dev/null
    until docker exec "$DB" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; do sleep 1; done
    for f in database/00*.sql infra/demo/seed.sql; do psql < "$f"; done
    docker run -d --name "$AUTH" --network "$NET" -v "$PWD/infra/demo:/demo:ro" "$IMAGE" python /demo/fake_auth.py >/dev/null
    docker run -d --name "$API" --network "$NET" -p "127.0.0.1:$PORT:8000" -v "$PWD/backend:/app:ro" --tmpfs /files \
      -e STORAGE_BASE_PATH=/files -e SUPABASE_URL="http://$AUTH:9999" -e SUPABASE_ANON_KEY=demo -e SUPABASE_SERVICE_ROLE_KEY=demo \
      -e SUPABASE_DB_HOST="$DB" -e SUPABASE_DB_USER=postgres -e SUPABASE_DB_PASSWORD=demo "$IMAGE" >/dev/null
    for _ in $(seq 30); do curl -fs "http://localhost:$PORT/api" >/dev/null 2>&1 && break; sleep 1; done
    curl -fs "http://localhost:$PORT/api" >/dev/null && echo "Demo copy ready on http://localhost:$PORT" ;;
  reseed) psql < infra/demo/seed.sql ;;
  down) down ;;
  *) echo "Usage: $0 up | reseed | down"; exit 1 ;;
esac
