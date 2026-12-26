/**
 * Brings together two devices' edits of one document, given the version both
 * started from. Whatever only one side changed is kept. Where both changed the
 * same item of a list, both versions stay, because losing a client's drawer is
 * worse than seeing it twice.
 */

type Json = Record<string, unknown>;
interface Item {
  readonly id: string;
}

const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isItems = (v: unknown): v is Item[] =>
  Array.isArray(v) && v.every((i) => isObject(i) && typeof i.id === 'string');

/** Key order does not matter, because each side may have built the object its own way. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => same(v, b[i]));
  }
  if (!isObject(a) || !isObject(b)) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((k) => same(a[k], b[k]));
}

function mergeItems(base: Item[], local: Item[], server: Item[], keepBoth: KeepBoth): Item[] {
  const was = new Map(base.map((i) => [i.id, i]));
  const mine = new Map(local.map((i) => [i.id, i]));
  const theirs = new Set(server.map((i) => i.id));
  const out: Item[] = [];
  for (const item of server) {
    const old = was.get(item.id);
    const own = mine.get(item.id);
    if (!own) {
      // Removed here: stays removed unless the other device has worked on it since.
      if (!old || !same(old, item)) out.push(item);
    } else if (same(own, item) || (old && same(own, old))) out.push(item);
    else if (old && same(item, old)) out.push(own);
    else out.push(item, keepBoth(own));
  }
  for (const item of local) {
    if (theirs.has(item.id)) continue;
    const old = was.get(item.id);
    if (!old || !same(old, item)) out.push(item);
  }
  return out;
}

export type KeepBoth = (item: Item) => Item;

export function mergeDocs(
  base: unknown,
  local: unknown,
  server: unknown,
  keepBoth: KeepBoth
): unknown {
  if (same(local, server) || same(local, base)) return server;
  if (same(server, base)) return local;
  if (isItems(local) && isItems(server)) {
    return mergeItems(isItems(base) ? base : [], local, server, keepBoth);
  }
  if (!isObject(local) || !isObject(server)) return local;
  const from = isObject(base) ? base : {};
  const out: Json = {};
  for (const key of new Set([...Object.keys(server), ...Object.keys(local)])) {
    const merged = mergeDocs(from[key], local[key], server[key], keepBoth);
    if (merged !== undefined) out[key] = merged;
  }
  return out;
}
