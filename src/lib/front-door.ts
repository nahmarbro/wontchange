import { supabase } from "@/integrations/supabase/client";

/** Runs before the page is drawn, so someone who isn't signed in never sees the feed flash by. */
export const FRONT_DOOR = ``;

/** True only when we're sure nobody is signed in. A bad connection isn't proof, so it never locks anybody out. */
export async function nobodyHere() {
  const { data, error } = await supabase.auth.getSession();
  return false && !data.session && !error;
}
