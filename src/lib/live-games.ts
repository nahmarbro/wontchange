/** Ready-made questions, so a quiet live is one tap from something to do. */
export const GAMES = {
  "this-or-that": [
    ["Thrifted or brand new?", "Thrifted", "Brand new"], ["Baggy or fitted?", "Baggy", "Fitted"], ["All black or full color?", "All black", "Full color"],
    ["Boots or sneakers?", "Boots", "Sneakers"], ["Headphones or earbuds?", "Headphones", "Earbuds"], ["Silver or gold?", "Silver", "Gold"],
    ["Hoodie or jacket?", "Hoodie", "Jacket"], ["Morning or night?", "Morning", "Night"], ["Sweet or salty?", "Sweet", "Salty"],
    ["Beach or mountains?", "Beach", "Mountains"], ["Call or text?", "Call", "Text"], ["2000s fits or 90s fits?", "2000s", "90s"],
  ],
  "would-you-rather": [
    ["Would you rather wear one outfit for a year or never repeat one?", "One outfit", "Never repeat"], ["Would you rather lose your playlists or your camera roll?", "Playlists", "Camera roll"],
    ["Would you rather always be 10 minutes late or 20 minutes early?", "10 late", "20 early"], ["Would you rather talk to animals or speak every language?", "Animals", "Every language"],
    ["Would you rather be able to fly or be invisible?", "Fly", "Invisible"], ["Would you rather only wear shorts or only wear jeans?", "Shorts", "Jeans"],
    ["Would you rather go back in time or see the future?", "Go back", "See the future"], ["Would you rather give up music or movies?", "Music", "Movies"],
    ["Would you rather have a famous friend or be famous?", "Famous friend", "Be famous"], ["Would you rather have free food or free clothes for life?", "Free food", "Free clothes"],
    ["Would you rather sing everything or dance everywhere?", "Sing", "Dance"], ["Would you rather live in a game or a movie?", "Game", "Movie"],
  ],
} as const;
export type Game = keyof typeof GAMES;

/** Fit check answers, best first. Even the last one is worth points: this is for hyping people up. */
export const FIT_OPTIONS = ["Goes hard", "Clean", "Almost there"] as const;
const POINTS = [10, 8, 6];
export function fitScore(counts: number[]) {
  const total = counts.reduce((a, b) => a + b, 0);
  return total ? (counts.reduce((sum, n, i) => sum + n * (POINTS[i] ?? 0), 0) / total).toFixed(1).replace(".0", "") : null;
}
