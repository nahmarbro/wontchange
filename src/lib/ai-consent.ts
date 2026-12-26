/** Set once somebody says yes. It lives with their account, so every phone they use knows. */
export const AI_OK = "ai_ok";
export const saidYes = (user: { user_metadata?: Record<string, unknown> } | null) => !!user?.user_metadata?.[AI_OK];
/** Kept in one place so every screen that asks says the same thing. */
export const AI_WHO = "Google (Gemini, reached through Lovable) and Cloudflare";
export const AI_WHAT = "what you post or write in public, your profile, photos, videos and songs, the pictures, polls, events and backgrounds you add to chats, and pictures from public lives you're in";
