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
export BURROW_WALL_NETS="$(opt wall_nets)"
u="$(opt homeschool_url)"; [ -n "$u" ] && export BURROW_HOMESCHOOL_URL="$u"
k="$(opt homeschool_key)"; [ -n "$k" ] && export BURROW_HOMESCHOOL_KEY="$k"
if [ "$(opt connect_home_assistant)" = "true" ] && [ -n "$SUPERVISOR_TOKEN" ]; then
  export BURROW_HASS_URL=http://supervisor/core
  export BURROW_HASS_TOKEN="$SUPERVISOR_TOKEN"
  w="$(opt weather_entity)"; [ -n "$w" ] && export BURROW_WEATHER_ENTITY="$w"
  # Family sign-in is Home Assistant's: its sidebar says who is looking, and a plain tab can use HA's login page.
  export BURROW_HA_INGRESS=1
  export BURROW_HA_AUTH_URL=http://homeassistant:8123
  l="$(opt ha_external_url)"; [ -n "$l" ] && export BURROW_HA_LOGIN_URL="$l"
fi

cd /app
# The family option, when filled in, is the house's family (server/seed.ts applyFamily).
bun -e "
const o = require('/data/options.json');
const people = Array.isArray(o.family) ? o.family : [];
if (people.length) require('fs').writeFileSync('/data/var/family.local.json', JSON.stringify({
  houseName: o.house_name || 'The Burrow',
  dailyTitle: 'The Daily Burrow',
  members: people.map((p, i) => ({
    name: p.name, username: p.username, role: p.role, sort: (i + 1) * 10,
    ...(p.ha_person ? { haPerson: p.ha_person } : {}),
    ...(p.birthday ? { birthday: p.birthday } : {}),
  })),
}, null, 2));
"
if [ ! -f var/burrow.sqlite ]; then
  bun run seed
  echo "---- First start: Burrow passwords (only needed if Home Assistant sign-in is off) ----"
  cat var/initial-credentials.txt 2>/dev/null || true
  echo "------------------------------------------------------------"
fi
[ -f var/family.local.json ] && bun tools/apply-family.ts
exec bun start
