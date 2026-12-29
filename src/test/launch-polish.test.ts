import { expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
import { showScore } from "@/lib/fit";
import { fineToFeature, nameProblem, screenText } from "@/lib/moderation";
import { songName } from "@/lib/song-clip";
import { forgetVideos } from "@/lib/videos.server";

it("keeps the worst usernames and fake staff out, and nobody else", () => {
  for (const bad of ["pedo", "p3do", "child_lover", "Owner", "admin", "wontchange_support", "apple"]) expect(nameProblem(bad), bad).toBeTruthy();
  for (const fine of ["mar", "torpedo", "applejuice", "modest", "gothkbbyy", "kiddo", "yoo69", "applereview"]) expect(nameProblem(fine), fine).toBeNull();
  expect(screenText("[DISPLAY NAME] childlover").severity).toBe("critical");
});
it("leaves crude tags off the front of Explore, but not normal ones", () => {
  for (const bad of ["cummingrn", "dick", "pornstar"]) expect(fineToFeature(bad), bad).toBe(false);
  for (const fine of ["wontchangechristmas", "vkei", "dickies", "grape", "cocktail", "document", "rainyfit"]) expect(fineToFeature(fine), fine).toBe(true);
});
it("hides a winner's low score and names that are just a file code", () => {
  expect([showScore(1.3), showScore(8.2)]).toEqual([false, true]);
  expect([songName("2483343df03e4710b7f06f45355a3ef9"), songName("Out 6ix (23)")]).toEqual(["Untitled song", "Out 6ix (23)"]);
});
it("throws away the copy when a video is deleted", async () => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "secret");
  const remove = vi.fn(async () => undefined);
  await forgetVideos(["a/1.mov", "a/2.jpg"], async () => ({ env: { VIDEOS: { delete: remove } } }));
  expect(remove).toHaveBeenCalledWith(["a/1.mov"]);
  vi.unstubAllEnvs();
});
