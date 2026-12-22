// A small QR code maker for profile links: text up to 106 bytes, medium error correction, versions 1 to 6.
// Kept in the app so making a card never sends someone's link to an outside service.

/** For each version: error-correction bytes per block, number of blocks, data bytes per block. */
const VERSIONS = [[10, 1, 16], [16, 1, 28], [26, 1, 44], [18, 2, 32], [24, 2, 43], [16, 4, 27]] as const;

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x = x & 128 ? (x << 1) ^ 0x11d : x << 1; }
const times = (a: number, b: number) => (a && b ? EXP[LOG[a]! + LOG[b]!]! : 0);

function errorBytes(data: number[], count: number) {
  let generator = [1];
  for (let i = 0; i < count; i++) {
    const next = Array<number>(generator.length + 1).fill(0);
    generator.forEach((g, j) => { next[j]! ^= g; next[j + 1]! ^= times(g, EXP[i]!); });
    generator = next;
  }
  const rest = [...data, ...Array<number>(count).fill(0)];
  for (let i = 0; i < data.length; i++) { const lead = rest[i]!; if (lead) generator.forEach((g, j) => { rest[i + j]! ^= times(g, lead); }); }
  return rest.slice(data.length);
}

const MASKS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (_r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

function penalty(grid: boolean[][]) {
  const n = grid.length;
  let score = 0, dark = 0;
  for (let a = 0; a < n; a++) {
    for (const at of [(i: number) => grid[a]![i]!, (i: number) => grid[i]![a]!]) {
      for (let i = 0, run = 0; i < n; i++) { run = i && at(i) === at(i - 1) ? run + 1 : 1; if (run === 5) score += 3; else if (run > 5) score++; }
    }
    for (let b = 0; b < n; b++) {
      if (grid[a]![b]) dark++;
      if (a && b && grid[a]![b] === grid[a - 1]![b] && grid[a]![b] === grid[a]![b - 1] && grid[a]![b] === grid[a - 1]![b - 1]) score += 3;
    }
  }
  return score + Math.floor(Math.abs(dark / (n * n) - 0.5) * 20) * 10;
}

/** Rows of dark (true) and light (false) squares. Leave a light border of 4 squares around it when drawing. */
export function qrCode(text: string): boolean[][] {
  const bytes = [...new TextEncoder().encode(text)];
  const version = VERSIONS.findIndex(([, blocks, size]) => bytes.length + 2 <= blocks * size) + 1;
  if (!version) throw new Error("That link is too long for a QR code.");
  const [ecc, blocks, size] = VERSIONS[version - 1]!;
  const capacity = blocks * size;

  // Byte mode marker (0100), length, text, end marker, then padding.
  let bits = "0100" + bytes.length.toString(2).padStart(8, "0") + bytes.map((b) => b.toString(2).padStart(8, "0")).join("") + "0000";
  bits = bits.padEnd(Math.ceil(bits.length / 8) * 8, "0");
  const data = bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)).slice(0, capacity);
  for (let i = 0; data.length < capacity; i++) data.push(i % 2 ? 0x11 : 0xec);
  const parts = Array.from({ length: blocks }, (_, i) => data.slice(i * size, (i + 1) * size));
  const checks = parts.map((part) => errorBytes(part, ecc));
  const stream: number[] = [];
  for (let i = 0; i < size; i++) for (const part of parts) stream.push(part[i]!);
  for (let i = 0; i < ecc; i++) for (const check of checks) stream.push(check[i]!);
  const streamBits = stream.map((b) => b.toString(2).padStart(8, "0")).join("");

  const n = 17 + version * 4;
  const base: (boolean | null)[][] = Array.from({ length: n }, () => Array<boolean | null>(n).fill(null));
  const put = (r: number, c: number, on: boolean) => { if (r >= 0 && c >= 0 && r < n && c < n) base[r]![c] = on; };
  for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]] as const) {
    for (let r = -1; r < 8; r++) for (let c = -1; c < 8; c++) {
      const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
      put(r0 + r, c0 + c, ring !== 2 && ring !== 4);
    }
  }
  if (version > 1) for (let r = -2; r < 3; r++) for (let c = -2; c < 3; c++) put(n - 7 + r, n - 7 + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
  for (let i = 8; i < n - 8; i++) { put(6, i, i % 2 === 0); put(i, 6, i % 2 === 0); }

  const formatCells = (i: number): [[number, number], [number, number]] => [
    i < 6 ? [i, 8] : i < 8 ? [i + 1, 8] : i === 8 ? [8, 7] : [8, 14 - i],
    i < 8 ? [8, n - 1 - i] : [n - 15 + i, 8],
  ];
  for (let i = 0; i < 15; i++) for (const [r, c] of formatCells(i)) put(r, c, false);
  put(n - 8, 8, true);

  const free: [number, number][] = [];
  for (let right = n - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right--;
    for (let i = 0; i < n; i++) for (const c of [right, right - 1]) { const r = up ? n - 1 - i : i; if (base[r]![c] === null) free.push([r, c]); }
  }
  let best: { grid: boolean[][]; score: number } | null = null;
  MASKS.forEach((mask, id) => {
    const grid = base.map((row) => row.map(Boolean));
    free.forEach(([r, c], i) => { grid[r]![c] = (streamBits[i] === "1") !== mask(r, c); });
    // Medium error correction is 00, followed by the mask number.
    let rest = id << 10;
    for (let i = 14; i >= 10; i--) if ((rest >> i) & 1) rest ^= 0x537 << (i - 10);
    const format = ((id << 10) | rest) ^ 0x5412;
    for (let i = 0; i < 15; i++) for (const [r, c] of formatCells(i)) grid[r]![c] = ((format >> i) & 1) === 1;
    const score = penalty(grid);
    if (!best || score < best.score) best = { grid, score };
  });
  return best!.grid;
}
