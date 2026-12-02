-- The Home Assistant user each person signs in as (server/ha-users.ts). Read from HA's
-- person entities, never typed in, so it is not exported: a restore links again on its own.
ALTER TABLE users ADD COLUMN ha_user_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS users_ha_user ON users(ha_user_id) WHERE ha_user_id IS NOT NULL;
