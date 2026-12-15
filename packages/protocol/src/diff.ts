/**
 * Snapshot deltas (owner's D6, 2026-12-15): instead of the whole table after every change, the server sends each
 * connection only what changed since the snapshot it sent that connection last. A delta is a list of operations on
 * plain JSON values:
 *   [path, value]  set the value at path (objects and arrays below it are replaced whole)
 *   [path]         remove the key at path
 * Paths are lists of object keys and array indexes. Arrays of a different length are replaced whole. `undefined`
 * counts as absent, as JSON has it. Applying copies only the objects along each changed path, so unchanged parts
 * keep their identity (React skips them).
 */
export type DiffPath = readonly (string | number)[];
export type DiffOp = readonly [DiffPath] | readonly [DiffPath, unknown];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** The operations that turn `a` into `b` (both plain JSON values). */
export function diffJson(a: unknown, b: unknown, path: (string | number)[] = [], ops: DiffOp[] = []): DiffOp[] {
  if (a === b) return ops;
  if (isObj(a) && isObj(b)) {
    for (const k of Object.keys(b)) {
      const bv = b[k];
      if (bv === undefined) continue;
      const av = a[k];
      if (av === undefined) ops.push([[...path, k], bv]);
      else diffJson(av, bv, [...path, k], ops);
    }
    for (const k of Object.keys(a)) if (a[k] !== undefined && b[k] === undefined) ops.push([[...path, k]]);
    return ops;
  }
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) {
    for (let i = 0; i < b.length; i++) diffJson(a[i], b[i], [...path, i], ops);
    return ops;
  }
  ops.push([path, b]);
  return ops;
}

/** `base` with the operations applied; `base` itself isn't changed. */
export function applyDiff<T>(base: T, ops: readonly DiffOp[]): T {
  let root: unknown = base;
  for (const op of ops) {
    const [path] = op;
    if (path.length === 0) {
      root = op.length === 2 ? op[1] : undefined;
      continue;
    }
    root = setIn(root, path, 0, op);
  }
  return root as T;
}

function setIn(node: unknown, path: DiffPath, i: number, op: DiffOp): unknown {
  const key = path[i]!;
  if (Array.isArray(node)) {
    // diffJson never removes from an array (a length change replaces the array), so this is always a set.
    const copy: unknown[] = [...(node as unknown[])];
    copy[key as number] = i === path.length - 1 ? op[1] : setIn(copy[key as number], path, i + 1, op);
    return copy;
  }
  const copy: Obj = { ...(node as Obj) };
  if (i < path.length - 1) copy[key] = setIn(copy[key], path, i + 1, op);
  else if (op.length === 2) copy[key] = op[1];
  else delete copy[key];
  return copy;
}
