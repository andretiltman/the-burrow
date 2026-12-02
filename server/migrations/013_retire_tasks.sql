-- Tasks and Burrow Koin moved to the family's HomeSchool app (server/modules/homeschool reads it).
-- Their tables go; the coin ledger's guard triggers first, so nothing refuses the drop.
DROP TRIGGER IF EXISTS tasks_koin_decision;
DROP TRIGGER IF EXISTS tasks_koin_earn_order;
DROP TRIGGER IF EXISTS tasks_koin_forever;
DROP TRIGGER IF EXISTS tasks_koin_kept;
DROP TRIGGER IF EXISTS tasks_koin_never_replaced;
DROP TRIGGER IF EXISTS tasks_koin_no_new_debt;
DROP TRIGGER IF EXISTS tasks_koin_own_tick;
DROP TRIGGER IF EXISTS tasks_koin_take_back_match;
DROP TRIGGER IF EXISTS tasks_koin_three_waiting;
DROP TABLE IF EXISTS tasks_koin;
DROP TABLE IF EXISTS tasks_koin_items;
DROP TABLE IF EXISTS tasks_koin_people;
DROP TABLE IF EXISTS tasks_zone_moments_next;
DROP TABLE IF EXISTS tasks_zone_moments;
DROP TABLE IF EXISTS tasks_zone_girls;
DROP TABLE IF EXISTS tasks_zone_sessions;
DROP TABLE IF EXISTS tasks_zone_settings;
DROP TABLE IF EXISTS tasks_wall_sessions;
DROP TABLE IF EXISTS tasks_pin_attempts;
DROP TABLE IF EXISTS tasks_pins;
DROP TABLE IF EXISTS tasks_meta;
DROP TABLE IF EXISTS tasks_people;
DROP TABLE IF EXISTS tasks_pardons;
DROP TABLE IF EXISTS tasks_events;
DROP TABLE IF EXISTS tasks_versions;
DROP TABLE IF EXISTS tasks_tasks;
DELETE FROM module_grants WHERE module_id = 'tasks';
