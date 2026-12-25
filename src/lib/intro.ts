import css from "./intro.css?raw";
import show from "./intro-show.js?raw";

type Intro = { done: boolean; ready: () => void; after: (fn: () => void) => void };
const intro = () => (typeof window === "undefined" ? undefined : (window as Window & { wcIntro?: Intro }).wcIntro);

/** What's inside #wc-intro. The script comes last, so everything it needs is already there. */
export const INTRO = `<style>${css}</style><canvas></canvas><div><h1></h1><p>A safe, kind place for friends.</p></div><script>${show}</script>`;

/** The page underneath is drawn, so the intro can fade once it has played. */
export const introReady = () => intro()?.ready();

/** Runs something as soon as the intro is out of the way, or right now if there isn't one. Returns a way to call it off. */
export function afterIntro(fn: () => void) {
  let off = false;
  const run = () => { if (!off) fn(); };
  const now = intro();
  if (now) now.after(run); else run();
  return () => { off = true; };
}
