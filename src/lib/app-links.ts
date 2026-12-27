/** Apple reads this to know which of our links open in the iPhone app. Site.linked in ios/App/Site.swift has the same list. */
export const APP_LINKS_PATH = "/.well-known/apple-app-site-association";
export const appLinks = () =>
  Response.json({ applinks: { details: [{ appIDs: ["RKV7ABKX49.com.wontchange.app"], components: [{ "/": "/reset-password" }] }] } });
