import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { PhoneVerification, usePhoneRecoveryEnabled } from "@/components/wontchange-v64-phone";
import { resetPhonePassword } from "@/lib/wontchange-v64-phone.functions";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { circleRpc, keptInvite, type CirclePerson } from "@/lib/circle";
import { hasLeaked, LEAKED } from "@/lib/leaked-password";
import { ageOn } from "@/lib/adults";
import { nameProblem } from "@/lib/moderation";
import { AI_OK, AI_WHAT, AI_WHO } from "@/lib/ai-consent";
import { useLooks } from "@/lib/owner";
import { PolkaDots } from "@/components/PolkaDots";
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
const field = "w-full rounded-xl border border-border bg-card px-4 py-3 text-base focus-visible:border-foreground focus-visible:outline-hidden sm:text-sm";
function Auth() {
  const navigate = useNavigate();
  const looks = useLooks(), dots = looks.length ? looks.flatMap((look) => look.dots) : undefined;
  const resetPhone = useServerFn(resetPhonePassword);
  const phoneRecoveryAvailable = usePhoneRecoveryEnabled();
  const [interactive, setInteractive] = useState(false);
  // Came from somebody's invite link: open on Join, and say who it was.
  const [invite, setInvite] = useState<string | null>(null);
  const [host, setHost] = useState<CirclePerson | null>(null);
  useEffect(() => {
    setInteractive(true);
    const code = keptInvite();
    if (!code) return;
    setInvite(code); setMode("up");
    circleRpc<CirclePerson | null>("wc90_who", { p_code: code }).then(setHost, () => undefined);
  }, []);
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [born, setBorn] = useState("");
  const [aiOk, setAiOk] = useState(false);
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
        const age = ageOn(born);
        if (age === null) { setMsg("Enter your real birth date."); return; }
        if (age < 18) { setMsg("Wontchange is only for people 18 and older."); return; }
        if (await hasLeaked(password)) { setMsg(LEAKED); return; }
        const badName = nameProblem(username);
        if (badName) { setMsg(badName); return; }
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: { username: username.toLowerCase(), [AI_OK]: new Date().toISOString(), ...(invite ? { invite } : {}) },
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
        else {
          // They're in either way. This only tells them, so nobody gets locked out.
          void hasLeaked(password).then((leaked) => { if (leaked) toast.warning("Your password has shown up in a leak from another site. Change it soon: sign out, then tap Forgot password.", { duration: 15_000 }); });
          navigate({ to: "/" });
        }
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
    <main data-auth-ready={interactive ? "true" : "false"} className="mx-auto flex min-h-[70vh] w-full max-w-md flex-col justify-center px-4 py-10">
      <div data-dots-stop className="rounded-3xl border border-border bg-background/90 p-6 shadow-2xl shadow-black/40 sm:p-8">
      <h1 className="font-display text-5xl font-extrabold tracking-tight">{mode === "in" ? "SIGN IN." : "JOIN."}</h1>
      {host && mode === "up" && <p className="mt-3 rounded-2xl bg-[#ffd400] px-4 py-3 text-sm font-bold text-black">@{host.username} invited you</p>}
      <div role="group" aria-label="Sign in or join" className="mt-6 flex gap-1 rounded-full bg-muted p-1 text-xs font-bold tracking-wider">
        {([["in", "SIGN IN"], ["up", "JOIN"]] as const).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={mode === id} disabled={!interactive} onClick={() => { setMode(id); setMsg(null); }} className={`flex-1 rounded-full py-2 ${mode === id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"}`}>
            {label}
          </button>
        ))}
      </div>
      <form className="mt-5 space-y-3" onSubmit={submit}>
        {mode === "up" && (
          <input required pattern="[A-Za-z0-9_]{3,24}" title="3–24 letters, numbers or _" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="USERNAME" aria-label="Username" autoComplete="username" autoCapitalize="none" className={field} />
        )}
        <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="EMAIL" aria-label="Email" autoComplete="email" inputMode="email" autoCapitalize="none" className={field} />
        <input required minLength={mode === "up" ? 7 : 6} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="PASSWORD" aria-label="Password" autoComplete={mode === "in" ? "current-password" : "new-password"} className={field} />
        {mode === "up" && (
          <label className="block text-xs text-muted-foreground">Birth date (18 and older only)
            <input required type="date" value={born} onChange={(e) => setBorn(e.target.value)} autoComplete="bday" className={`mt-1 ${field}`} />
          </label>
        )}
        {mode === "up" && (
          <label className="flex items-start gap-3 text-xs leading-relaxed text-muted-foreground">
            <input required type="checkbox" checked={aiOk} onChange={(e) => setAiOk(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-primary" />
            <span>It's okay to send {AI_WHAT}, to AI services run by {AI_WHO} for safety checks.</span>
          </label>
        )}
        <button disabled={busy || !interactive} className="w-full rounded-full bg-primary py-3.5 text-xs font-bold tracking-wider text-primary-foreground disabled:opacity-50">
          {mode === "in" ? "SIGN IN" : "CREATE ACCOUNT"}
        </button>
        {msg && <p role="alert" className="text-center text-sm text-muted-foreground">{msg}</p>}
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
      <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">By joining you say you're 18 or older and agree to our <Link to="/safety" className="underline">safety rules</Link> and <a href="/privacy" className="underline">privacy policy</a>.</p>
      </div>
      <PolkaDots colors={dots} />
    </main>
  );
}