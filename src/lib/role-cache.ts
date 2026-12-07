type RoleClient = {
  rpc: (name: string) => PromiseLike<{ data: unknown; error: unknown }>;
  auth?: { onAuthStateChange?: (cb: () => void) => unknown };
};
type Entry = { at: number; promise: Promise<string | null> };

const TTL_MS = 5 * 60_000;
const caches = new WeakMap<object, Map<string, Entry>>();

/**
 * The staff check only decides whether to show a button (the server re-checks every action), but every post card used
 * to ask for it separately: a feed of 60 posts meant 60 identical requests. This shares one answer per client and
 * function, forgets it after 5 minutes or when the user signs in or out, and never remembers a failed lookup.
 */
export function cachedRole(client: RoleClient, fn: "wc3_my_role" | "wc3_role"): Promise<string | null> {
  let perClient = caches.get(client);
  if (!perClient) {
    const created = new Map<string, Entry>();
    perClient = created;
    caches.set(client, created);
    try {
      client.auth?.onAuthStateChange?.(() => created.clear());
    } catch {
      // Without auth events the 5 minute expiry still applies.
    }
  }
  const hit = perClient.get(fn);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.promise;
  const store = perClient;
  const promise = Promise.resolve(client.rpc(fn)).then(
    ({ data, error }) => {
      if (error) {
        if (store.get(fn)?.promise === promise) store.delete(fn);
        return null;
      }
      return typeof data === "string" ? data : null;
    },
    () => {
      if (store.get(fn)?.promise === promise) store.delete(fn);
      return null;
    },
  );
  store.set(fn, { at: Date.now(), promise });
  return promise;
}
