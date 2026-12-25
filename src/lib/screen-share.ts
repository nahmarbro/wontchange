/**
 * Whether this browser can leave the live's own voices out of the computer's sound. Chrome and Edge 140 and up, on Windows and Mac.
 * Anywhere else, the computer's sound has everybody's voices in it, and sharing it plays them back to the live.
 */
export const leavesVoicesOut = () => typeof navigator !== "undefined"
  && (navigator.mediaDevices?.getSupportedConstraints?.() as { restrictOwnAudio?: boolean } | undefined)?.restrictOwnAudio === true
  && !/Linux|CrOS/.test(navigator.userAgent);

/**
 * What to ask the browser for when sharing a screen. Chrome and Edge only; others skip what they don't know.
 * Movie mode takes just the sound of the tab you pick. The other way takes everything the computer plays, where the live's voices can be left out.
 */
export const shareOptions = (movie: boolean, clean = leavesVoicesOut()) => ({
  video: { frameRate: { ideal: 30, max: 30 }, width: { max: 1920 }, height: { max: 1080 }, ...(movie ? { displaySurface: "browser" } : {}) },
  audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, restrictOwnAudio: true },
  // A window's own sound isn't safe either: a browser window's has every tab in it, the live too.
  systemAudio: !movie && clean ? "include" : "exclude", windowAudio: !movie && clean ? "system" : "exclude", surfaceSwitching: "include", selfBrowserSurface: "exclude",
  // A whole screen can only come with the whole computer's sound, so movie mode doesn't offer it.
  ...(movie ? { monitorTypeSurfaces: "exclude" } : {}),
});
/** Browsers may still hand over sound they weren't asked for. Only another tab's sound is sure to have no voices from the live in it. `kept` is what the browser says it did about them. */
export const mayUseSound = (movie: boolean, surface: string | undefined, kept?: boolean, clean = leavesVoicesOut()) => surface === "browser" || (!movie && clean && kept !== false);
