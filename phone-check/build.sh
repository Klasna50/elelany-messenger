#!/bin/bash
# Temporary: builds this version ("new") with made-up chats into sites/. SITES names more: the ways in ways.py fit commit 44b1918.
set -e
here=$(cd "$(dirname "$0")" && pwd); repo=$(cd "$here/.." && pwd); out=${1:-$repo/sites}
rm -rf "$out" /tmp/site-*
mkdir -p "$out/plain"
echo '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" /><meta name="apple-mobile-web-app-capable" content="yes" /><meta name="apple-mobile-web-app-title" content="Elelany" /><title>Plain</title></head><body style="background: #fde"><p style="height: 200px"></p><button aria-label="Mira" style="height: 80px">Mira</button></body></html>' > "$out/plain/index.html"
for site in ${SITES:-new released nozoom}; do
  work=/tmp/site-$site
  [ $site = released ] && NEW=origin/main || NEW=HEAD
  mkdir -p "$work/netlify/functions/link-preview" "$out"
  git -C "$repo" archive "${NEW:-HEAD}" src public index.html package.json tailwind.config.js postcss.config.js vite.config.ts tsconfig.json tsconfig.node.json | tar -x -C "$work"
  cp "$here/supabaseClient.ts" "$work/src/supabaseClient.ts"
  python3 "$here/ways.py" $site "$work/src"
  if [ $site = nozoom ]; then echo 'window.addEventListener("click", (event) => { if ((event.target as Element).closest("button")) event.preventDefault(); });' >> "$work/src/secondTap.ts"; fi
  ln -s "$repo/node_modules" "$work/node_modules"
  (cd "$work" && npx vite build --logLevel error)
  cp -r "$work/dist" "$out/$site"
done
ls "$out"/*
