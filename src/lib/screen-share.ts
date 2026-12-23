/**
 * What to ask the browser for when sharing a screen. Chrome and Edge only; others skip what they don't know.
 * Movie mode takes just the sound of the tab or window you pick. The other way takes everything the computer plays.
 */
export const shareOptions = (movie: boolean) => ({
  video: { frameRate: { ideal: 30, max: 30 }, width: { max: 1920 }, height: { max: 1080 }, ...(movie ? { displaySurface: "browser" } : {}) },
  // The live's own voices are left out so nobody hears an echo.
  audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, restrictOwnAudio: true },
  systemAudio: movie ? "exclude" : "include", windowAudio: movie ? "window" : "system", surfaceSwitching: "include", selfBrowserSurface: "exclude",
  // A whole screen can only come with the whole computer's sound, so movie mode doesn't offer it.
  ...(movie ? { monitorTypeSurfaces: "exclude" } : {}),
});
/** Older browsers may still hand over a whole screen. Its sound would have everything in it, so movie mode drops it. */
export const mayUseSound = (movie: boolean, surface: string | undefined) => !movie || surface !== "monitor";
