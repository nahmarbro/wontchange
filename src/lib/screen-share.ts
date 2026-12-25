/**
 * Whether this browser can leave the live's own voices out of the computer's sound. Chrome and Edge 140 and up, on Windows and Mac.
 * Anywhere else, the computer's sound has everybody's voices in it, and sharing it plays them back to the live.
 */
export const leavesVoicesOut = () => typeof navigator !== "undefined"
  && (navigator.mediaDevices?.getSupportedConstraints?.() as { restrictOwnAudio?: boolean } | undefined)?.restrictOwnAudio === true
  && !/Linux|CrOS/.test(navigator.userAgent);

/** VR headsets, like a Quest. Their browser calls itself Linux and can't promise to leave voices out, but a headset has no other way to share a movie with sound. */
export const inHeadset = () => typeof navigator !== "undefined" && /OculusBrowser|PicoBrowser|\bQuest\b/.test(navigator.userAgent);
/** Whether to share the sound of a window or a whole screen. On a headset the live's voices may come along. */
export const sharesComputerSound = () => leavesVoicesOut() || inHeadset();

/**
 * What to ask the browser for when sharing a screen. Chrome and Edge only; others skip what they don't know.
 * A tab brings just its own sound. A window or a whole screen brings everything the computer plays, and only where the live's voices can be left out, or on a headset.
 * Movie mode opens on the tabs, because nothing else can get into a tab's sound.
 */
export const shareOptions = (movie: boolean, whole = sharesComputerSound()) => ({
  video: { frameRate: { ideal: 30, max: 30 }, width: { max: 1920 }, height: { max: 1080 }, ...(movie ? { displaySurface: "browser" } : {}) },
  audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, restrictOwnAudio: true },
  // A window's "own" sound isn't safe: a browser window's has every tab in it, the live too. The computer's sound can have the live taken out.
  systemAudio: whole ? "include" : "exclude", windowAudio: whole ? "system" : "exclude", surfaceSwitching: "include", selfBrowserSurface: "exclude",
  // A whole screen would have no sound here, and a movie needs it.
  ...(movie && !whole ? { monitorTypeSurfaces: "exclude" } : {}),
});
/** Just one tab, with just its own sound. Whole screens and windows aren't offered where the browser listens to that. */
export const tabOptions = () => ({ ...shareOptions(true, false), monitorTypeSurfaces: "exclude" as const });
/** The browser gave us something other than the tab they asked for. */
export class NotATabError extends Error { constructor() { super(inHeadset() ? "That wasn't a tab. If your headset doesn't list tabs, use Movie mode instead. It takes the echo out." : "That wasn't a tab. Share again and pick one under tabs."); } }
/** Browsers may still hand over sound they weren't asked for. Another tab's sound never has the live's voices in it. `kept` is what the browser says it did about them. */
export const mayUseSound = (surface: string | undefined, kept?: boolean, clean = leavesVoicesOut()) => surface === "browser" || inHeadset() || (clean && kept !== false);
