import { createServerFn } from "@tanstack/react-start";
import { phoneRecoveryEnabled } from "./wontchange-v64-phone";

// Browser-safe status probe: it returns a boolean only and never touches the auth service.
export const phoneRecoveryStatus = createServerFn({method:"GET"}).handler(async () => {
  const env = process.env as Record<string, string | undefined>;
  return { enabled: phoneRecoveryEnabled(env) };
});
