import { AI_WHAT, AI_WHO } from "@/lib/ai-consent";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy — WONTCHANGE" },
      { name: "description", content: "What WONTCHANGE keeps about you, who sees it, and how to delete it." },
      { property: "og:title", content: "Privacy — WONTCHANGE" },
      { property: "og:description", content: "What WONTCHANGE keeps about you, who sees it, and how to delete it." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Privacy,
});

const PARTS: [string, string[]][] = [
  ["What we keep", [
    "Your account: email, username, password (scrambled, so we can't read it), and a phone number if you add one.",
    "Whether you said you're 18 or older. We don't keep your birth date.",
    "In some states, whether you passed an ID check. We never get your ID or selfie, and we ask Stripe to erase them after.",
    "We use your internet connection to tell which state you're in for that check. We don't save it.",
    "What you put on Wontchange: your profile, posts, pictures, videos, music, comments, messages, servers and lives you host or join.",
    "Who you follow, block and report, and your settings.",
    "If you turn on notifications, an address for your phone or browser so we can send them (iPhone alerts go through Apple).",
  ]],
  ["What we use it for", [
    "Running the app: showing your posts, delivering your messages and connecting your calls and lives.",
    "Safety: checking what people post, handling reports and stopping people who break the rules.",
  ]],
  ["Who can see it", [
    "Your profile, public posts, pins and boards can be seen by everyone.",
    "Staff can see posts, pictures and messages that were reported or held for a safety check. The owner can join any live, and everyone in it sees when that happens.",
    "Companies that run parts of the app for us: Supabase (accounts and storage) and Cloudflare (hosting, videos, lives and calls).",
    "Stripe, if you do an ID check or pay for something.",
    "YouTube, Spotify and SoundCloud, when you play something from them. Their own privacy rules apply.",
    "The police or child safety groups, when the law requires it or someone is in danger.",
  ]],
  ["AI safety checks", [
    `We send some things to outside AI services run by ${AI_WHO}, only to check them for things that break our rules.`,
    `That covers ${AI_WHAT}. Calls, voice messages and the words in private messages aren't sent.`,
    "We ask you before we do this. To take it back, delete your account or email us.",
  ]],
  ["Camera and microphone", ["They're only used when you turn them on for a call, a live or a recording. Your phone or browser asks you first."]],
  ["Deleting your account", ["Go to Settings, then Account, messaging & support, then Delete account. It happens right away and deletes your profile, posts, photos, videos, songs, comments and messages.", "We only keep a note that an account was deleted.", "If you can't sign in, email us and we'll do it."]],
  ["Age", ["Wontchange is only for people 18 and older. If you know someone younger is using it, email us and we'll look into it."]],
];

function Privacy() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-14 sm:px-12">
      <h1 className="font-display text-5xl font-extrabold tracking-tight">PRIVACY.</h1>
      <p className="mt-4 text-sm text-muted-foreground">Last updated December 28, 2026</p>
      {PARTS.map(([title, lines]) => (
        <section key={title} className="mt-8">
          <h2 className="font-bold">{title}</h2>
          <ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-muted-foreground">{lines.map((l) => <li key={l}>{l}</li>)}</ul>
        </section>
      ))}
      <p className="mt-8 text-sm">Questions? Email <a className="underline" href="mailto:wewontchange@yahoo.com">wewontchange@yahoo.com</a>.</p>
    </main>
  );
}
