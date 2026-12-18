#!/bin/sh
set -e
echo "[ov] applying database migrations..."
node database/migrate.mjs
echo "[ov] seeding detection rules and admin account..."
node database/seed.mjs
echo "[ov] starting OBLIVION VIEW WEB on ${HOST:-0.0.0.0}:${PORT:-4173}"
exec node server.mjs
