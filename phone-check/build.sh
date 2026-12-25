#!/bin/bash
# Temporary: builds this version ("new") and the released one ("live") with made-up chats into sites/.
set -e
here=$(cd "$(dirname "$0")" && pwd); repo=$(cd "$here/.." && pwd); out=${1:-$repo/sites}
rm -rf "$out" /tmp/site-new /tmp/site-live
for site in new live; do
  work=/tmp/site-$site
  mkdir -p "$work/netlify/functions/link-preview" "$out"
  git -C "$repo" archive "$([ $site = new ] && echo "${NEW:-HEAD}" || echo origin/main)" src public index.html package.json tailwind.config.js postcss.config.js vite.config.ts tsconfig.json tsconfig.node.json | tar -x -C "$work"
  cp "$here/supabaseClient.ts" "$work/src/supabaseClient.ts"
  ln -s "$repo/node_modules" "$work/node_modules"
  (cd "$work" && npx vite build --logLevel error)
  cp -r "$work/dist" "$out/$site"
done
ls "$out"/*
