export type Theme = { name: string; bg: string; fg: string; accent: string; card: string };

/** Ready-made looks. Every one keeps its words easy to read (tested in themes.test.tsx). */
export const THEMES: Theme[] = [
  { name: "Classic", bg: "#111111", fg: "#f5f5f5", accent: "#4da3ff", card: "#1c1c1c" },
  { name: "Paper", bg: "#f7f4ee", fg: "#1a1a1a", accent: "#e4572e", card: "#ffffff" },
  { name: "Bubblegum", bg: "#ffd6e8", fg: "#3b0a2a", accent: "#ff3c8e", card: "#fff0f6" },
  { name: "Ocean", bg: "#0b2545", fg: "#eef4ed", accent: "#5fd3f3", card: "#13315c" },
  { name: "Forest", bg: "#1b3022", fg: "#f1f7ed", accent: "#9be564", card: "#24412e" },
  { name: "Sunset", bg: "#2d1b3d", fg: "#fff3e6", accent: "#ff9f1c", card: "#3e2652" },
  { name: "Gold", bg: "#050507", fg: "#f6f1e6", accent: "#ffc21a", card: "#17171a" },
  { name: "Chrome", bg: "#d5d9de", fg: "#101214", accent: "#1f3dff", card: "#eef0f3" },
  { name: "Cherry", bg: "#3a0612", fg: "#ffeef0", accent: "#ff5c6c", card: "#540b1c" },
  { name: "Rave", bg: "#0d1204", fg: "#f3ffe0", accent: "#b6ff2e", card: "#1b230c" },
  { name: "Lilac", bg: "#e6dcff", fg: "#21123f", accent: "#6b3df5", card: "#f5f0ff" },
  { name: "Clay", bg: "#9c4022", fg: "#fff4ea", accent: "#ffd9a0", card: "#83331a" },
];
