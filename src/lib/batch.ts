/**
 * Joins lookups made at the same moment into one request. Sixty posts each asking for their own likes was
 * sixty database requests; this makes it one. The same access rules apply, because it is the same signed-in client.
 */
export function batcher<T>(load: (ids: string[]) => Promise<Map<string, T>>, size = 60) {
  type Waiting = { done: (value: T | undefined) => void; fail: (error: unknown) => void };
  let queue = new Map<string, Waiting[]>(), timer: ReturnType<typeof setTimeout> | undefined;
  const run = () => {
    const now = [...queue];
    queue = new Map(); timer = undefined;
    for (let i = 0; i < now.length; i += size) {
      const part = now.slice(i, i + size);
      load(part.map(([id]) => id)).then(
        (found) => part.forEach(([id, all]) => all.forEach((w) => w.done(found.get(id)))),
        (error) => part.forEach(([, all]) => all.forEach((w) => w.fail(error))),
      );
    }
  };
  return (id: string) => new Promise<T | undefined>((done, fail) => {
    queue.set(id, [...(queue.get(id) ?? []), { done, fail }]);
    timer ??= setTimeout(run, 10);
  });
}

/** Collects rows under one of their columns. */
export function groupBy<R, K extends keyof R>(rows: R[], key: K) {
  const out = new Map<string, R[]>();
  for (const row of rows) { const k = String(row[key]); const list = out.get(k); if (list) list.push(row); else out.set(k, [row]); }
  return out;
}
