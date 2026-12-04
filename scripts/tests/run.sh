#!/usr/bin/env bash
# Headless regression tests (Chrome + Playwright for Python).
#   pip install playwright pillow && playwright install chromium   (or set CHROME=/path/to/chrome)
# Usage: bash scripts/tests/run.sh            # all tests
#        bash scripts/tests/run.sh t2 s1      # some
set -uo pipefail
cd "$(dirname "$0")"
export REPO="$(cd ../.. && pwd)"
mkdir -p /tmp/hd && cp fixtures/p*.jpg fixtures/test.pdf fixtures/legacy*.json /tmp/ && cp fixtures/backup-v4.zip /tmp/hd/backup.zip
python3 ../check-release.py || exit 1
python3 server.py 8765 "$REPO/app" & SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT
sleep 1
tests=("$@"); [ ${#tests[@]} -eq 0 ] && tests=(smoke t2 t3 t4 t5 t6 s1 s2 s3 s4 s5 s6 s7 s8 s9 s10 s11 s12 s13 s14 s15 s16 s17 s18 s19 s20 s21 s22 s23 s24)
fail=0
for t in "${tests[@]}"; do
  echo "=== $t"
  out=$(timeout 600 python3 "$t.py" 2>&1 | grep -v "agent-proxy\|accounts.google\|android.clients"; [ ${PIPESTATUS[0]} -eq 124 ] && echo "Traceback: $t timed out after 10 minutes")
  echo "$out"
  if echo "$out" | grep -q "Traceback" || echo "$out" | grep -Eq "errors( A| B)? \[.+\]"; then echo "!!! $t FAILED"; fail=1; fi
done
exit $fail
