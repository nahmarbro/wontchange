export const NOTE_PHOTO_BUCKET = "note-photos";
export const NOTE_PHOTO_MAX_BYTES = 2 * 1024 * 1024;

export function isStaticNotePhoto(bytes: Uint8Array, mime: string, maxBytes = NOTE_PHOTO_MAX_BYTES) {
  if (bytes.length < 12 || bytes.length > maxBytes) return false;
  if (mime === "image/jpeg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff &&
      bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9;
  }
  if (mime !== "image/png" || ![137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte)) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks = new TextDecoder();
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = view.getUint32(offset);
    const next = offset + 12 + length;
    if (next > bytes.length) return false;
    const type = chunks.decode(bytes.subarray(offset + 4, offset + 8));
    if (type === "acTL" || type === "fcTL" || type === "fdAT") return false;
    if (type === "IEND") return length === 0 && next === bytes.length;
    offset = next;
  }
  return false;
}
