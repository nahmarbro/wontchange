import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { PhoneVerification, usePhoneRecoveryEnabled } from "@/components/wontchange-v64-phone";
import { resetPhonePassword } from "@/lib/wontchange-v64-phone.functions";
import { supabase } from "@/integrations/supabase/client";
import { ForgotPasswordPanel } from "@/components/wontchange-all-in-one";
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
  const resetPhone = useServerFn(resetPhonePassword);
  const phoneRecoveryAvailable = usePhoneRecoveryEnabled();
  const [interactive, setInteractive] = useState(false);
  useEffect(() => { setInteractive(true); }, []);
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState("");
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmMsg, setConfirmMsg] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const cleanEmail = email.trim();
      if (mode === "up") {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: { username: username.toLowerCase() },
            emailRedirectTo: `${window.location.origin}/auth`,
          },
        });
        if (error) {
          setMsg(error.message);
        } else if (data.session) {
          navigate({ to: "/settings" });
        } else {
          setMsg("Account created. Check the inbox for " + cleanEmail + " and open the verification link before signing in.");
          setMode("in");
          setPassword("");
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
        if (error) setMsg(error.message);
        else navigate({ to: "/settings" });
      }
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  const resendConfirmation = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = confirmEmail.trim();
    if (!clean) return;
    setConfirmBusy(true);
    setConfirmMsg(null);
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: clean,
        options: { emailRedirectTo: `${window.location.origin}/auth` },
      });
      setConfirmMsg(
        error
          ? error.message || "Couldn't send confirmation email. Try again."
          : "If that email needs confirmation, a new link will arrive shortly."
      );
    } catch (err) {
      setConfirmMsg(err instanceof Error ? err.message : "Couldn't send confirmation email. Try again.");
    } finally {
      setConfirmBusy(false);
    }
  };
  return (
    <main data-auth-ready={interactive ? "true" : "false"} className="mx-auto max-w-sm px-5 py-16">
      <h1 className="font-display text-5xl font-extrabold tracking-tight">{mode === "in" ? "SIGN IN." : "JOIN."}</h1>
      <form className="mt-8 space-y-3" onSubmit={submit}>
        {mode === "up" && (
          <input required pattern="[A-Za-z0-9_]{3,24}" title="3–24 letters, numbers or _" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="USERNAME" aria-label="Username" className={field} />
        )}
        <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="EMAIL" aria-label="Email" className={field} />
        <input required minLength={6} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="PASSWORD" aria-label="Password" className={field} />
        <button disabled={busy || !interactive} className="w-full rounded-full bg-primary py-3 text-xs font-bold tracking-wider text-primary-foreground disabled:opacity-50">
          {mode === "in" ? "SIGN IN" : "CREATE ACCOUNT"}
        </button>
      </form>
      {mode === "in" && <><ForgotPasswordPanel client={supabase} />{phoneRecoveryAvailable && <PhoneVerification client={supabase} Button={Button} recover={(data) => resetPhone({data})} />}</>}
      {mode === "in" && (
        <div className="mt-2">
          <button
            type="button"
            onClick={() => {
              setConfirmOpen((open) => !open);
              setConfirmMsg(null);
              if (!confirmEmail && email.trim()) setConfirmEmail(email.trim());
            }}
            className="py-1.5 text-xs tracking-wider text-muted-foreground underline"
          >
            Confirm email?
          </button>
          {confirmOpen && (
            <form className="mt-2 space-y-2" onSubmit={resendConfirmation}>
              <input
                required
                type="email"
                autoComplete="email"
                value={confirmEmail}
                onChange={(e) => setConfirmEmail(e.target.value)}
                placeholder="CONFIRMATION EMAIL"
                aria-label="Confirmation email"
                className={field}
              />
              <button disabled={confirmBusy} className="w-full rounded-full border border-border py-2.5 text-xs font-bold tracking-wider disabled:opacity-50">
                {confirmBusy ? "SENDING..." : "RESEND CONFIRMATION EMAIL"}
              </button>
            </form>
          )}
          {confirmMsg && <p role="status" className="mt-2 text-sm text-muted-foreground">{confirmMsg}</p>}
        </div>
      )}
      <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">By joining you agree to be kind and follow our <Link to="/safety" className="underline">safety rules</Link>. Under 13? Ask a parent before joining.</p>
      {msg && <p className="mt-4 text-sm text-muted-foreground">{msg}</p>}
      <button type="button" disabled={!interactive} onClick={() => setMode(mode === "in" ? "up" : "in")} className="mt-6 text-xs tracking-wider text-muted-foreground underline">
        {mode === "in" ? "NEW HERE? CREATE AN ACCOUNT" : "ALREADY HAVE AN ACCOUNT? SIGN IN"}
      </button>
    </main>
  );
}