#!/bin/sh
# Server side of set-n8n-key.ps1: reads the key on stdin, stores it as the single N8N_API_KEY line
# in /docker/solar-console/.env, tests it against n8n, and restarts the console.
set -e
read -r K || true
K=$(printf %s "$K" | tr -cd 'A-Za-z0-9._-')   # Windows PowerShell adds a BOM / CR when piping
[ ${#K} -ge 20 ] || { echo "No key received. Nothing changed."; exit 1; }
cd /docker/solar-console
code=$(docker exec hermes-n8n-vps wget -qO /dev/null --server-response --header "X-N8N-API-KEY: $K" \
  http://127.0.0.1:5678/api/v1/workflows/SALESQ01CHAT0001 2>&1 | awk '/HTTP\//{print $2}' | tail -1)
echo "n8n answered: ${code:-no answer}"
[ "$code" = 200 ] || { echo "Key rejected by n8n. Nothing changed."; exit 1; }
umask 077
cp .env ".env.bak-$(date +%Y%m%d-%H%M%S)"
grep -v '^N8N_API_KEY=' .env > .env.new
printf 'N8N_API_KEY=%s\n' "$K" >> .env.new
mv .env.new .env
docker compose up -d --force-recreate 2>&1 | tail -1
