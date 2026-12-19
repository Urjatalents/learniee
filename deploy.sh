#!/bin/bash
set -e
cd /home/ubuntu/app

# wait_healthy <service>: waits up to 5 min for Docker's healthcheck (/api/health).
wait_healthy() {
  local svc="$1" cid status
  cid=$(docker compose ps -q "$svc")
  for i in $(seq 1 60); do
    status=$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$cid" 2>/dev/null || echo none)
    if [ "$status" = "healthy" ]; then
      echo "$svc is healthy"
      return 0
    fi
    sleep 5
  done
  echo "$svc did not become healthy in 5 minutes (last status: $status)" >&2
  docker compose logs --tail=50 "$svc" >&2
  return 1
}

git pull --ff-only
docker compose build app
docker compose --profile tools build migrate
docker compose --profile tools run --rm migrate
docker compose up -d --no-deps app
wait_healthy app
docker compose up -d
wait_healthy app2
docker image prune -f
