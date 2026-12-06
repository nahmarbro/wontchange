const audioTypes: Record<string, string> = {
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  mp4: "audio/mp4",
  wav: "audio/wav",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  webm: "audio/webm",
};

const audioAliases: Record<string, string> = {
  "audio/x-m4a": "audio/mp4",
  "audio/m4a": "audio/mp4",
  "audio/x-wav": "audio/wav",
  "audio/wave": "audio/wav",
  "audio/mp3": "audio/mpeg",
};

export const MUSIC_ACCEPT = [
  ...new Set(Object.values(audioTypes)),
  ...Object.keys(audioAliases),
  ...Object.keys(audioTypes).map((extension) => "." + extension),
].join(",");

export function fileExtension(name?: string) {
  return name?.match(/\.([^.]+)$/)?.[1].toLowerCase() ?? "";
}

export function musicUploadMime(file: Pick<File, "name" | "type">) {
  const mime = file.type.toLowerCase().split(";")[0].trim();
  const extension = fileExtension(file.name);
  if (!mime || mime === "application/octet-stream" || mime === "video/mp4" && extension === "m4a") {
    return audioTypes[extension];
  }
  const normalized = audioAliases[mime] ?? mime;
  return Object.values(audioTypes).includes(normalized) ? normalized : undefined;
}
