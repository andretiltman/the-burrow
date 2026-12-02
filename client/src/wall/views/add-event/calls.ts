/**
 * The Add page's requests (run ISA wall-kit F7), each through the app's one
 * `call`, so the api object is unchanged. Who is adding rides in its own
 * header, the face picked on the page (no PIN), and every calendar write is a
 * route the server fences to the wall's networks.
 */
import { call } from '../../../api.ts';
import type { Answer, WallEvent } from './flow.ts';

export type WallPerson = { id: string; name: string; initial: string; parent: boolean };

const BASE = '/api/panel/m/calendar/wall';
const by = (person: string) => ({ 'X-Burrow-Wall-Person': person });
const json = (body: unknown, person: string): RequestInit =>
  ({ headers: { 'content-type': 'application/json', ...by(person) }, body: JSON.stringify(body) });

export const wallCalls = {
  people: () => call<{ people: WallPerson[] }>(`${BASE}/people`),
  added: () => call<{ events: WallEvent[] }>(`${BASE}/events`),
  add: (person: string, body: Record<string, unknown>) => call<Answer>(`${BASE}/events`, { method: 'POST', ...json(body, person) }),
  change: (person: string, id: string, body: Record<string, unknown>) =>
    call<Answer>(`${BASE}/events/${encodeURIComponent(id)}`, { method: 'PATCH', ...json(body, person) }),
  remove: (person: string, id: string) =>
    call<Answer>(`${BASE}/events/${encodeURIComponent(id)}`, { method: 'DELETE', headers: by(person) }),
  /** Pat's voice add (H3): the wall drew its Undo bar. No face needed; the server starts its 12 seconds from the first call. */
  shown: (id: string) => call<{ id: string; until: string }>(`${BASE}/events/${encodeURIComponent(id)}/shown`, { method: 'POST' }),
  /** Undo of Pat's voice add, inside its window. No face needed: Undo is the voice add's guard. */
  undo: (id: string) => call<Answer>(`${BASE}/events/${encodeURIComponent(id)}/undo`, { method: 'POST' }),
};
