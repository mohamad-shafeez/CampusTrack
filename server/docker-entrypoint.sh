#!/bin/sh
set -eu

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  node ../node_modules/prisma/build/index.js migrate deploy --schema ./prisma/schema.prisma
  node ../node_modules/prisma/build/index.js db execute --file ./prisma/sql/constraints.sql --schema ./prisma/schema.prisma
fi

if [ "${SEED_DEMO_DATA:-false}" = "true" ]; then
  node ../node_modules/tsx/dist/cli.mjs ./prisma/seed.ts
fi

exec node dist/index.js
