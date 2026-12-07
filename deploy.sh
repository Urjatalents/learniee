#!/bin/bash
set -e
cd /home/ubuntu/app
git pull --ff-only
docker compose build app
docker compose --profile tools build migrate
docker compose --profile tools run --rm migrate
docker compose up -d --no-deps app
sleep 30
docker compose up -d
docker image prune -f