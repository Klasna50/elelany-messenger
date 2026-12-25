#!/bin/bash
# Temporary: builds this version ("new") with made-up chats into sites/, and other ways to keep the page still (ways.py).
set -e
here=$(cd "$(dirname "$0")" && pwd); repo=$(cd "$here/.." && pwd); out=${1:-$repo/sites}
rm -rf "$out" /tmp/site-*
for site in ${SITES:-new jump trick back early feint first after anchor}; do
  work=/tmp/site-$site
  mkdir -p "$work/netlify/functions/link-preview" "$out"
  git -C "$repo" archive "${NEW:-HEAD}" src public index.html package.json tailwind.config.js postcss.config.js vite.config.ts tsconfig.json tsconfig.node.json | tar -x -C "$work"
  cp "$here/supabaseClient.ts" "$work/src/supabaseClient.ts"
  python3 "$here/ways.py" $site "$work/src"
  ln -s "$repo/node_modules" "$work/node_modules"
  (cd "$work" && npx vite build --logLevel error)
  cp -r "$work/dist" "$out/$site"
done
ls "$out"/*
