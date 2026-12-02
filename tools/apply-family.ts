#!/usr/bin/env bun
/**
 * Applies the family file to the existing database (server/seed.ts applyFamily):
 * the HA app runs it at every start with its `family` option written to
 * <db dir>/family.local.json. Adds who is missing, switches off who is not listed.
 */
import { defaultDbPath, openDb } from '../server/db.ts';
import { allMigrations } from '../server/modules/index.ts';
import { applyFamily } from '../server/seed.ts';

const db = openDb(defaultDbPath(), allMigrations());
try {
  const { added, disabled } = applyFamily(db);
  console.log(`family: ${added.length ? `added ${added.join(', ')}` : 'nobody new'}${disabled.length ? `; switched off ${disabled.join(', ')}` : ''}`);
} finally {
  db.close();
}
