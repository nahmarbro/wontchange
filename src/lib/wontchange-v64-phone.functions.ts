import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { hasLeaked, LEAKED } from "./leaked-password";
import { phoneRecoveryEnabled, resetPasswordWithSms, validatePhoneReset } from "./wontchange-v64-phone";

// Public recovery endpoint: fresh SMS proof, not a browser user ID, authorizes the reset.
export const resetPhonePassword = createServerFn({method:"POST"})
  .inputValidator((input:{phone:string;code:string;password:string}) => validatePhoneReset(input))
  .handler(async ({data}) => {
    const env = process.env as Record<string, string | undefined>;
    if (!phoneRecoveryEnabled(env)) throw new Error("Phone recovery is not configured yet. Use email recovery.");
    const url = env["SUPABASE_URL"];
    const key = env["SUPABASE_PUBLISHABLE_KEY"] ?? env["SUPABASE_ANON_KEY"];
    if (!url || !key) throw new Error("Phone recovery is not configured yet. Use email recovery.");
    // Before the code is used up, so they can try again with the same one.
    if (await hasLeaked(data.password)) throw new Error(LEAKED);
    const proof = createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>{
      const headers = new Headers(init?.headers);
      if(key.startsWith("sb_") && headers.get("Authorization")===`Bearer ${key}`) headers.delete("Authorization");
      headers.set("apikey",key);
      return fetch(input,{...init,headers});
    }}});
    return resetPasswordWithSms(proof,async () => {
      const {supabaseAdmin} = await import("@/integrations/supabase/client.server");
      return supabaseAdmin;
    },data);
  });