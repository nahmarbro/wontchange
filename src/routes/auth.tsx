import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — WONTCHANGE" },
      { name: "description", content: "Sign in or join WONTCHANGE." },
      { property: "og:title", content: "Sign in — WONTCHANGE" },
      { property: "og:description", content: "Sign in or join WONTCHANGE." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Auth,
});

const field = "w-full border border-border bg-card px-4 py-3 text-sm focus:outline-hidden";

function Auth() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    if (mode === "up") {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.origin, data: { username: username.toLowerCase() } },
      });
      if (error) setMsg(error.message);
      else if (!data.session) setMsg("Check your email to confirm your account.");
      else navigate({ to: "/settings" });
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setMsg(error.message);
      else navigate({ to: "/settings" });
    }
    setBusy(false);
  };

  const social = async (provider: "google" | "lovable") => {
    const result = await lovable.auth.signInWithOAuth(provider, { redirect_uri: window.location.origin });
    if (result.error) return setMsg("Sign-in didn't work. Please try again.");
    if (result.redirected) return;
    navigate({ to: "/settings" });
  };

  return (
    <main className="mx-auto max-w-sm px-5 py-16">
      <h1 className="font-display text-5xl font-extrabold tracking-tight">{mode === "in" ? "SIGN IN." : "JOIN."}</h1>
      <div className="mt-8 space-y-2">
        <button type="button" onClick={() => social("google")} className="flex w-full items-center justify-center gap-2.5 rounded-full border border-[#8E918F] bg-[#131314] px-3 py-3 text-sm font-medium text-[#E3E3E3]">
          <svg aria-hidden="true" width="18" height="18" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
          Continue with Google
        </button>
        <button type="button" onClick={() => social("lovable")} className="flex w-full items-center justify-center gap-2.5 rounded-full border border-border bg-card px-3 py-3 text-sm font-medium [&_svg]:size-[18px]">
          <LovableMark />
          Continue with Lovable
        </button>
      </div>
      <p className="my-6 text-center text-[11px] tracking-[0.2em] text-muted-foreground">OR</p>
      <form className="space-y-3" onSubmit={submit}>
        {mode === "up" && (
          <input required pattern="[A-Za-z0-9_]{3,24}" title="3–24 letters, numbers or _" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="USERNAME" aria-label="Username" className={field} />
        )}
        <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="EMAIL" aria-label="Email" className={field} />
        <input required minLength={6} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="PASSWORD" aria-label="Password" className={field} />
        <button disabled={busy} className="w-full rounded-full bg-primary py-3 text-xs font-bold tracking-wider text-primary-foreground disabled:opacity-50">
          {mode === "in" ? "SIGN IN" : "CREATE ACCOUNT"}
        </button>
      </form>
      <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">By joining you agree to be kind and follow our <Link to="/safety" className="underline">safety rules</Link>. Under 13? Ask a parent before joining.</p>
      {msg && <p className="mt-4 text-sm text-muted-foreground">{msg}</p>}
      <button type="button" onClick={() => setMode(mode === "in" ? "up" : "in")} className="mt-6 text-xs tracking-wider text-muted-foreground underline">
        {mode === "in" ? "NEW HERE? CREATE AN ACCOUNT" : "ALREADY HAVE AN ACCOUNT? SIGN IN"}
      </button>
    </main>
  );
}
