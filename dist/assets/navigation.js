import { SITES } from './sites.js';

// The model's street plan defines the order used by labels, cards, buttons and arrow keys.
export const STOPS = Object.keys(SITES);

export const isStop = id => Object.hasOwn(SITES, id);

export function readAddress(hash) {
  // Old role links open the corresponding landmark just like a direct link.
  const id = hash === '#ai-engineer' ? 'ai' : hash === '#data-engineer' ? 'data' : hash.slice(1);
  if (isStop(id)) return { view: 'landmark', id };
  if (id === 'city') return { view: 'city' };
  if (id === 'doc' || id === 'page') return { view: 'resume' };
  return { view: 'page' };
}

export function adjacentStop(id, direction) {
  if (id == null) return direction < 0 ? STOPS.at(-1) : STOPS[0];
  const index = STOPS.indexOf(id);
  return STOPS[(index + direction + STOPS.length) % STOPS.length];
}
