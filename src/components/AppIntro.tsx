import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";
import { INTRO, introReady } from "@/lib/intro";

/** The loading intro: the name bounces in while dots fall behind it. Hidden until its own script decides to play it. */
export const AppIntro = () => <div id="wc-intro" aria-hidden hidden suppressHydrationWarning dangerouslySetInnerHTML={{ __html: INTRO }} />;

/** Tells the intro when there's a page to show. */
export function IntroReady() {
  const idle = useRouterState({ select: (s) => s.status === "idle" });
  useEffect(() => { if (idle) introReady(); }, [idle]);
  return null;
}
