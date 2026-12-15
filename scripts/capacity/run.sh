#!/bin/bash
# Capacity test (docs/capacity-render-free.md): a fresh database, the server limited like Render's free instance
# (0.1 CPU, 512 MB), then the ladder of tables. Local containers only; never production.
# Once, before the first run:
#   docker network create vegas-cap
#   docker run -d --name vegas-cap-pg --network vegas-cap -e POSTGRES_PASSWORD=cap-throwaway -e POSTGRES_DB=vegas postgres:17-alpine
#   docker run -d --name vegas-cap-srv --network vegas-cap -p 127.0.0.1:8899:8899 node:22-bookworm-slim sleep infinity
#   git archive HEAD | docker exec -i vegas-cap-srv sh -c 'mkdir -p /app && tar -xf - -C /app'
#   docker cp scripts/capacity/metrics.mjs vegas-cap-srv:/app/metrics.mjs
#   docker exec vegas-cap-srv bash -c 'cd /app && npm i -g pnpm@11.18.0 && pnpm install --frozen-lockfile --filter "@vegas/server..." --prod=false'
#   docker update --cpus 0.1 --memory 512m --memory-swap 512m vegas-cap-srv
set -e
cd "$(dirname "$0")/../.."
docker restart vegas-cap-srv >/dev/null
docker exec vegas-cap-pg psql -U postgres -qc "drop database if exists vegas" -c "create database vegas"
for f in supabase/migrations/*.sql; do docker exec -i vegas-cap-pg psql -U postgres -d vegas -v ON_ERROR_STOP=1 -q < "$f" >/dev/null; done
docker exec vegas-cap-pg psql -U postgres -d vegas -qc "alter role vegas_server with login password 'cap-throwaway'"
docker restart vegas-cap-srv >/dev/null
KEY=$(openssl rand -base64 32)
docker exec -d -e NODE_ENV=development -e PORT=8899 -e HOST=0.0.0.0 -e DATABASE_URL="postgres://vegas_server:cap-throwaway@vegas-cap-pg:5432/vegas?sslmode=disable" -e EVENT_KEY="$KEY" -e VEGAS_E2E_RATE_LIMIT=10000 ${EDGE:+-e VEGAS_E2E_NO_WS_DEFLATE=1} vegas-cap-srv bash -c 'cd /app/apps/server && exec node --import tsx --import /app/metrics.mjs src/main.ts > /tmp/server.log 2>&1'
for i in $(seq 1 60); do curl -s -m 5 http://127.0.0.1:8899/api/health >/dev/null && break; sleep 3; done
docker inspect vegas-cap-srv -f 'limits: cpus={{.HostConfig.NanoCpus}} mem={{.HostConfig.Memory}}'
cd apps/server && pnpm exec tsx ../../scripts/capacity/load.mts
