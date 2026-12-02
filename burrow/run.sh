#!/bin/sh
# Start The Burrow with its data kept in the app's /data folder (included in HA backups).
set -e
opt() { bun -e "const o = require('/data/options.json'); const v = o[process.argv[1]]; process.stdout.write(v == null ? '' : String(v))" "$1"; }

mkdir -p /data/var
rm -rf /app/var
ln -s /data/var /app/var

export BURROW_HOST=0.0.0.0
export BURROW_PORT=7780
export BURROW_TZ="$(opt timezone)"
export BURROW_HOUSE_NAME="$(opt house_name)"
[ "$(opt demo_mode)" = "false" ] && export BURROW_DEMO_MODE=off
if [ "$(opt connect_home_assistant)" = "true" ] && [ -n "$SUPERVISOR_TOKEN" ]; then
  export BURROW_HASS_URL=http://supervisor/core
  export BURROW_HASS_TOKEN="$SUPERVISOR_TOKEN"
  w="$(opt weather_entity)"; [ -n "$w" ] && export BURROW_WEATHER_ENTITY="$w"
fi

cd /app
if [ ! -f var/burrow.sqlite ]; then
  bun run seed
  echo "---- First start: parent sign-in for the family portal ----"
  cat var/initial-credentials.txt 2>/dev/null || true
  echo "------------------------------------------------------------"
fi
exec bun start
