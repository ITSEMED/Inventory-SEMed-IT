#!/bin/bash
cd "$(dirname "$0")"
node ultra.mjs 0 day clear both >/dev/null 2>&1   # build once
for c in "day clear" "night clear" "day rain" "night rain"; do for l in 0 1 2 3; do NOBUILD=1 node ultra.mjs $l $c both 2>&1 | tail -1 | cut -c1-700; done; done
