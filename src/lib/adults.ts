import { supabase } from "@/integrations/supabase/client";

export type AgeState = "ok" | "ask" | "under";

/** Whole years old on a day. Null when it isn't a real date, or not one a living person could have. */
export function ageOn(born: string, today = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(born);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])], real = new Date(y, mo - 1, d);
  if (real.getFullYear() !== y || real.getMonth() !== mo - 1 || real.getDate() !== d) return null;
  const month = today.getMonth() + 1, had = month > mo || (month === mo && today.getDate() >= d);
  const age = today.getFullYear() - y - (had ? 0 : 1);
  return age < 0 || age > 120 ? null : age;
}

export async function ageRpc(name: "wc100_state" | "wc100_answer", args: Record<string, unknown> = {}): Promise<AgeState | null> {
  const { data, error } = await (supabase as any).rpc(name, args);
  if (error) throw new Error(error.message || "Something went wrong. Try again.");
  return data as AgeState | null;
}
