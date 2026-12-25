import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ID_STATES, stateOf } from "./id-check";

export const getIdState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => (await import("./id-check.server")).idState(context.userId, stateOf(getRequest())));

export const startIdCheck = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const request = getRequest();
    return (await import("./id-check.server")).startId(context.userId, stateOf(request), new URL(request.url).origin);
  });

/** For staff: whether it's switched on, and which state the app thinks they're in. */
export const idCheckStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await (await import("./posts.server")).assertStaff(context.userId);
    const key = await (await import("./id-check.server")).identityKey();
    return { on: !!key, test: !!key?.startsWith("rk_test_"), here: stateOf(getRequest()), states: Object.values(ID_STATES) };
  });
