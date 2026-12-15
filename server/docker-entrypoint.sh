#!/bin/sh
set -eu

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  node ../node_modules/prisma/build/index.js migrate deploy --schema ./prisma/schema.prisma
  node ../node_modules/prisma/build/index.js db execute --file ./prisma/sql/constraints.sql --schema ./prisma/schema.prisma
fi

exec node dist/index.js
