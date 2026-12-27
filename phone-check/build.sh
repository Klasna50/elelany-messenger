#!/bin/bash
# Temporary: builds this version ("new") and the released one with made-up chats into sites/.
set -e
here=$(cd "$(dirname "$0")" && pwd); repo=$(cd "$here/.." && pwd); out=${1:-$repo/sites}
rm -rf "$out"
for site in new released; do
  work=$(mktemp -d)
  [ $site = released ] && from=origin/main || from=HEAD
  mkdir -p "$out"
  git -C "$repo" archive "$from" src public index.html package.json tailwind.config.js postcss.config.js vite.config.ts tsconfig.json tsconfig.node.json netlify | tar -x -C "$work"
  cp "$here/supabaseClient.ts" "$work/src/supabaseClient.ts"
  ln -s "$repo/node_modules" "$work/node_modules"
  (cd "$work" && npx vite build --logLevel error)
  cp -r "$work/dist" "$out/$site"; rm -rf "$work"
done
ls "$out"/*
