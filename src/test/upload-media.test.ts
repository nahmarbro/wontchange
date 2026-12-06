import { describe, expect, it } from "vitest";
import { validateChatMedia } from "@/components/wontchange-v64-media";
import { musicUploadMime } from "@/lib/upload-media";

describe("chat attachment formats", () => {
  it("recognizes iPhone media with missing or alternate MIME metadata", () => {
    expect(validateChatMedia({ name: "IMG_1234.MOV", type: "", size: 100 })).toBe("video");
    expect(validateChatMedia({ name: "IMG_1234.MOV", type: "video/x-quicktime", size: 100 })).toBe("video");
    expect(validateChatMedia({ name: "IMG_1234.JPEG", type: "application/octet-stream", size: 100 })).toBe("image");
  });

  it("rejects empty files and unsupported explicit MIME types", () => {
    expect(() => validateChatMedia({ name: "photo.jpg", type: "", size: 0 })).toThrow(/non-empty/);
    expect(() => validateChatMedia({ name: "photo.jpg", type: "text/html", size: 100 })).toThrow(/Choose/);
  });
});

describe("music uploads", () => {
  it("normalizes Voice Memos files to the storage bucket’s allowed MIME type", () => {
    for (const type of ["", "audio/x-m4a", "video/mp4", "audio/mp4; codecs=mp4a.40.2"]) {
      expect(musicUploadMime({ name: "Voice Memo.M4A", type })).toBe("audio/mp4");
    }
  });

  it("does not relabel unsupported codecs or explicitly identified videos", () => {
    expect(musicUploadMime({ name: "song.aac", type: "audio/aac" })).toBeUndefined();
    expect(musicUploadMime({ name: "clip.mp4", type: "video/mp4" })).toBeUndefined();
  });
});
