#!/usr/bin/env bash
# Run before publishing app/. Fails if anything private, a recipe bundle or a backup is inside app/,
# or if a file listed in app/js/assets.js is missing.
set -euo pipefail
cd "$(dirname "$0")/.."
fail=0
err() { echo "FEIL: $*"; fail=1; }

[ -d app ] || { echo "Fant ikke app/"; exit 1; }

# 1. No bundles, backups or private material inside app/
while IFS= read -r f; do err "privat fil/pakke/kopi i app/: $f"; done < <(
  find app \( -iname '*.zip' -o -iname '*backup*.json' -o -iname '*oppskrift*.json' -o -iname '*.pdf' -o -path '*/private/*' \) -print)
if grep -rlq '"kind"[[:space:]]*:[[:space:]]*"bundle"' app 2>/dev/null; then
  err "en oppskriftspakke ligger i app/: $(grep -rl '"kind"[[:space:]]*:[[:space:]]*"bundle"' app | tr '\n' ' ')"
fi

# 2. private/ must be gitignored and untracked
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  git check-ignore -q private/x || err "private/ er ikke i .gitignore"
  [ -z "$(git ls-files private)" ] || err "filer i private/ er lagt til i git: $(git ls-files private | tr '\n' ' ')"
fi

# 3. Every asset in the offline list exists
for a in $(grep -oE "'[^']+'" app/js/assets.js | tr -d "'"); do
  [ "$a" = "./" ] && continue
  [ -e "app/${a#./}" ] || err "mangler fil fra assets.js: $a"
done

# 4. Reminder about the cache version
echo "Cache-versjon: $(grep -oE "atelier-v[0-9]+" app/sw.js) (øk den i app/sw.js når appfiler er endret)"

if [ "$fail" -ne 0 ]; then echo "Ikke publiser før feilene er rettet."; exit 1; fi
echo "OK – app/ kan publiseres."
