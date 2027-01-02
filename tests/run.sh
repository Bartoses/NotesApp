#!/bin/bash
# Runs the browser tests against a local copy of SB with stand-ins for every outside service.
# Needs: a finished `npm run build`, Playwright with Chromium, and PostgreSQL's own programs.
#   tests/run.sh            every suite, six lanes at a time
#   tests/run.sh sync home  only these
# All people, projects and pages in here are made up.
cd "$(dirname "$0")/.." || exit 1
ROOT=$PWD
PG=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | tail -1); PG=${PG:-$(pg_config --bindir)}
WORK=$(mktemp -d); chmod 711 "$WORK"; mkdir "$WORK/pg"
pg() { if [ "$(id -u)" = 0 ]; then su postgres -c "$1"; else bash -c "$1"; fi; }
[ "$(id -u)" = 0 ] && chown postgres "$WORK/pg"
trap 'pg "$PG/pg_ctl -D $WORK/pg/d -m immediate stop" >/dev/null 2>&1; rm -rf "$WORK"' EXIT
pg "$PG/initdb -D $WORK/pg/d -U postgres -A trust && $PG/pg_ctl -D $WORK/pg/d -o '-p 5498 -k $WORK/pg' -l $WORK/pg/log -w start" >/dev/null || exit 1
openssl req -x509 -newkey rsa:2048 -nodes -keyout "$WORK/tls.key" -out "$WORK/tls.pem" -days 2 -subj /CN=localhost -addext subjectAltName=DNS:localhost 2>/dev/null

lane() {
  local n=$1 L="$WORK/lane$1"; shift
  mkdir -p "$L/ui" "$L/mock"; cp tests/suites/*.js tests/stand-ins/*.js "$WORK"/tls.* "$L/"; mv "$L/ai.js" "$L/mock/server.js"
  # Every lane has its own ports and database.
  sed -i -E "s#\b310([01])\b#3${n}0\1#g; s#\b40([13456])0\b#4${n}\10#g; s#\bneon\b#lane$n#g; s#/tmp/sbpg#$WORK/pg#g; s#\b5499\b#5498#g" "$L"/*.js "$L"/mock/*.js
  for t in "$@"; do
    psql -h "$WORK/pg" -p 5498 -U postgres -qAt -d postgres -c "drop database if exists lane$n with (force)" -c "create database lane$n" 2>/dev/null
    rm -f "$L"/mock/{next.json,heads.json,process-calls,heads-calls,heads-request.json,week.json,week-calls,week-request.json,image.json,image-calls,image-request.json} "$L/fail"
    local pids=() env=(SB_WEATHER_MOCK=http://localhost:4${n}60 WEATHER_HOME=39.741,-104.993 ANTHROPIC_API_KEY=test ANTHROPIC_BASE_URL=http://localhost:4${n}10 APP_PASSCODE=abcd SB_SECRET=$(printf 'ab%.0s' $(seq 32)) DATABASE_URL=postgres://postgres@127.0.0.1:5498/lane$n NODE_EXTRA_CA_CERTS="$L/tls.pem" SB_PUSH_MOCK=https://localhost:4${n}40/ CRON_SECRET=cronsecret GOOGLE_CLIENT_ID=id GOOGLE_CLIENT_SECRET=sec SB_GOOGLE_MOCK=http://localhost:4${n}30)
    for m in mock/server gmock pmock mbox wmock; do FAIL_FLAG="$L/fail" node "$L/$m.js" >/dev/null 2>&1 & pids+=($!); done
    local cards=(); case $t in nav|cards|simple|home|menu|things|off|mobile) cards=(HOME_CARDS_URL=https://localhost:4${n}50 HOME_CARDS_ANON_KEY=anon-test);; esac
    env -u HTTPS_PROXY -u https_proxy "${env[@]}" "${cards[@]}" node node_modules/next/dist/bin/next start -p 3${n}00 >"$L/next.log" 2>&1 & pids+=($!)
    [ "$t" = cards ] && { env -u HTTPS_PROXY -u https_proxy "${env[@]}" HOME_CARDS_URL=https://localhost:4${n}50 node node_modules/next/dist/bin/next start -p 3${n}01 >/dev/null 2>&1 & pids+=($!); }
    for i in $(seq 60); do curl -s --noproxy '*' -o /dev/null "http://localhost:3${n}00/" && break; sleep .3; done; [ "$t" = cards ] && sleep 2
    timeout 90 node -r "$L/pin.js" "$L/$t.js" >"$L/out" 2>&1; local code=$?
    echo "$t: $(grep -c ^PASS "$L/out") passed, $(grep -c ^FAIL "$L/out") failed"; grep -A25 ^FAIL "$L/out"
    { [ $code != 0 ] || grep -q ^FAIL "$L/out"; } && echo "$t" >>"$WORK/failed"
    [ -n "$SHOTS" ] && mkdir -p "$SHOTS" && cp "$L"/ui/*.png "$SHOTS/" 2>/dev/null
    kill "${pids[@]}" 2>/dev/null; wait "${pids[@]}" 2>/dev/null
  done
}

if [ $# -gt 0 ]; then lane 5 "$@"; else
  # Mostly waiting on the browser, so six at a time is fine on four cores.
  lane 4 week talk cards simple &
  lane 5 heads prio siri event found &
  lane 6 drive nav export &
  lane 7 mobile sort ui2 safety &
  lane 8 snow menu home sync cursor &
  lane 9 things off g mail image &
  wait
fi
[ ! -s "$WORK/failed" ] && echo "All passed." || { echo "Failed: $(tr '\n' ' ' <"$WORK/failed")"; exit 1; }
