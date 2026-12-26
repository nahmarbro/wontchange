import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/safety")({
  head: () => ({
    meta: [
      { title: "Safety & community rules — WONTCHANGE" },
      { name: "description", content: "How WONTCHANGE keeps everyone safe and respected." },
      { property: "og:title", content: "Safety & community rules — WONTCHANGE" },
      { property: "og:description", content: "How WONTCHANGE keeps everyone safe and respected." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Safety,
});

const RULES = [
  ["Protect kids. Always.", "Any content that sexualizes, exploits or endangers a child is blocked instantly, the account is paused, and our team reviews it for reporting to authorities."],
  ["No hate.", "Racism, sexism, homophobia, transphobia, religious hate, slurs and discrimination of any kind are not allowed."],
  ["No bullying.", "Don't insult, threaten, embarrass or pile on anyone. Never tell someone to hurt themselves. Jokes and swearing are okay. Going after someone, or not stopping when they ask, isn't."],
  ["18 and older only.", "If you're under 18, you can't have an account. If you think somebody is, report them."],
  ["Know the line.", "Fashion, art and dark styles are welcome. Don't sell, promote or encourage drugs, tobacco, heavy drinking or weapons, and don't show anyone how to get or use them. Close-ups of hard drugs and very revealing photos get covered. No nudity, porn or sex acts, nobody who looks under 18, and no real gore or threats."],
  ["Use what's yours.", "Only share music, photos and videos you made or have permission to use. If somebody shared your work without asking, report it or email us and we'll take it down."],
  ["Stay private.", "Never share your address, school, phone number or passwords. Never meet someone from the internet alone. If someone asks you to keep secrets that scare you, tell someone you trust and report them."],
  ["Be kind.", "Treat everyone with kindness, fairness and respect — that's what WONTCHANGE is about."],
];

function Safety() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-14 sm:px-12">
      <h1 className="font-display text-5xl font-extrabold tracking-tight">SAFE HERE.</h1>
      <p className="mt-4 text-sm text-muted-foreground">Posts, stories, photos, videos and profiles are checked before anyone else sees them.</p>
      <ol className="mt-10 space-y-6">
        {RULES.map(([t, d], i) => (
          <li key={t} className="grid grid-cols-[auto_minmax(0,1fr)] gap-4">
            <span className="font-display text-2xl font-extrabold text-verified">{i + 1}</span>
            <div><h2 className="font-bold">{t}</h2><p className="mt-1 text-sm text-muted-foreground">{d}</p></div>
          </li>
        ))}
      </ol>
      <section className="mt-12 border border-border bg-card p-6 text-sm">
        <h2 className="font-display text-lg font-bold tracking-wider">HOW WE KEEP YOU SAFE</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-muted-foreground">
          <li>Words are screened for slurs, bullying and grooming — even when letters are swapped to hide them.</li>
          <li>Photos, videos and songs on posts and profiles are reviewed by AI from Google and Cloudflare before they go live. Songs in the shared music library are checked when somebody reports them.</li>
          <li>Songs in posts, stories, notes, profiles and the music page play for 30 seconds at most. Only share music you have the rights to.</li>
          <li>Anything the checker isn't sure about waits for a human moderator.</li>
          <li>Repeated or serious problems pause the account automatically.</li>
          <li>The owner of WONTCHANGE can join any live to help or keep it safe, including friends lives. Everyone in it always sees when that happens.</li>
          <li>You can report posts, profiles, songs, messages and lives. Reports about children hide the post right away.</li>
          <li>You can block anyone from their profile or their posts. Their posts disappear for you, and yours disappear for them.</li>
        </ul>
      </section>
      <section id="contact" className="mt-6 border border-border p-6 text-sm">
        <h2 className="font-bold">Contact us</h2>
        <p className="mt-2 text-muted-foreground">Questions, reports, or somebody used your work without asking? Email <a className="underline" href="mailto:wewontchange@yahoo.com">wewontchange@yahoo.com</a>. For music or photos, include a link to it and tell us it's yours.</p>
      </section>
      <section id="private-photos" className="mt-6 border border-border p-6 text-sm">
        <h2 className="font-bold">A private photo of you was shared without your permission?</h2>
        <p className="mt-2 text-muted-foreground">We take it down within 48 hours, real or fake, and any copies we know about. You don't need an account. Email <a className="underline" href="mailto:wewontchange@yahoo.com?subject=Take%20down%20a%20private%20photo">wewontchange@yahoo.com</a> with a link to the post or the username that shared it, a sentence saying it was shared without your permission, your name as a signature, and how to reach you. Someone you trust can send it for you. If you're signed in, you can also report the post and pick "Private photo shared without permission", which hides it right away.</p>
      </section>
      <section className="mt-6 border border-border p-6 text-sm">
        <h2 className="font-bold">Need help now?</h2>
        <p className="mt-2 text-muted-foreground">If you feel unsafe, talk to someone you trust. In the US you can call or text 988 any time. To report child exploitation, use the NCMEC CyberTipline at report.cybertip.org or call 1-800-843-5678.</p>
      </section>
    </main>
  );
}
