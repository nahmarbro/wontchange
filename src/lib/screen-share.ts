/**
 * Whether this browser can leave the live's own voices out of the computer's sound. Chrome and Edge 140 and up, on Windows and Mac.
 * Anywhere else, the computer's sound has everybody's voices in it, and sharing it plays them back to the live.
 */
export const leavesVoicesOut = () => typeof navigator !== "undefined"
  && (navigator.mediaDevices?.getSupportedConstraints?.() as { restrictOwnAudio?: boolean } | undefined)?.restrictOwnAudio === true
  && !/Linux|CrOS/.test(navigator.userAgent);

/**
 * What to ask the browser for when sharing a screen. Chrome and Edge only; others skip what they don't know.
 * A tab brings just its own sound. A window or a whole screen brings everything the computer plays, and only where the live's voices can be left out.
 * Movie mode opens on the tabs, because nothing else can get into a tab's sound.
 */
export const shareOptions = (movie: boolean, clean = leavesVoicesOut()) => ({
  video: { frameRate: { ideal: 30, max: 30 }, width: { max: 1920 }, height: { max: 1080 }, ...(movie ? { displaySurface: "browser" } : {}) },
  audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, restrictOwnAudio: true },
  // A window's "own" sound isn't safe: a browser window's has every tab in it, the live too. The computer's sound can have the live taken out.
  systemAudio: clean ? "include" : "exclude", windowAudio: clean ? "system" : "exclude", surfaceSwitching: "include", selfBrowserSurface: "exclude",
  // A whole screen would have no sound here, and a movie needs it.
  ...(movie && !clean ? { monitorTypeSurfaces: "exclude" } : {}),
});
/** Browsers may still hand over sound they weren't asked for. Another tab's sound never has the live's voices in it. `kept` is what the browser says it did about them. */
export const mayUseSound = (surface: string | undefined, kept?: boolean, clean = leavesVoicesOut()) => surface === "browser" || (clean && kept !== false);
