import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}

const signUpInput = z.object({
  email: z.string().email().max(255),
  password: z.string().min(6).max(72),
  username: z.string().regex(/^[a-z0-9_]{3,24}$/),
});

export const adminSignUp = createServerFn({ method: "POST" })
  .inputValidator((d) => signUpInput.parse(d))
  .handler(async ({ data }) => {
    const db = await admin();
    const { error } = await db.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { username: data.username },
    });
    if (error) {
      const taken = /already|registered|exists|duplicate/i.test(error.message);
      throw new Error(
        taken
          ? "That email already has an account. Try signing in."
          : error.message || "Couldn't create account."
      );
    }
    return { ok: true };
  });
