import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { musicEmbed, parseMusicLink, resolveShortMusicLink } from "@/lib/music-links";
import { MusicLinkChip, MusicLinkPicker } from "@/components/MusicLinkPicker";
import { useState } from "react";

it("accepts SoundCloud and Spotify song links and tidies them", () => {
  expect(parseMusicLink("https://on.soundcloud.com/F4jFqlL1aGM89b91PF")).toEqual({ provider: "soundcloud", url: "https://on.soundcloud.com/F4jFqlL1aGM89b91PF" });
  expect(parseMusicLink("soundcloud.com/artist/song?utm=1#t=2")).toEqual({ provider: "soundcloud", url: "https://soundcloud.com/artist/song" });
  expect(parseMusicLink("https://open.spotify.com/track/abc123?si=zzz")).toEqual({ provider: "spotify", url: "https://open.spotify.com/track/abc123" });
  expect(parseMusicLink("https://open.spotify.com/intl-de/album/abc")?.provider).toBe("spotify");
  expect(parseMusicLink("https://spotify.link/xyz")?.provider).toBe("spotify");
});

it("refuses other sites, look-alike hosts, odd schemes and bare home pages", () => {
  for (const bad of [
    "", "https://example.com/a/b", "http://soundcloud.com/a/b", "javascript:alert(1)",
    "https://soundcloud.com.evil.com/a/b", "https://evilsoundcloud.com/a/b", "https://user:pw@soundcloud.com/a/b",
    "https://soundcloud.com/", "https://soundcloud.com/artist", "https://open.spotify.com/", "https://open.spotify.com/user/x",
    "https://soundcloud.com:8443/a/b", `https://soundcloud.com/a/${"x".repeat(300)}`,
  ]) expect(parseMusicLink(bad), bad).toBeNull();
});

it("shows the official player right in the post, with no tap needed and no link out", () => {
  const view = render(<MusicLinkChip link={{ provider: "soundcloud", url: "https://soundcloud.com/a/b" }} />);
  const src = document.querySelector("iframe")?.getAttribute("src") ?? "";
  expect(src).toContain("w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2Fa%2Fb");
  expect(src).toContain("auto_play=true");
  expect(src).toContain("show_teaser=false");
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.queryByRole("button")).toBeNull();
  view.rerender(<MusicLinkChip link={{ provider: "spotify", url: "https://open.spotify.com/track/abc" }} />);
  expect(document.querySelector("iframe")?.getAttribute("src")).toBe("https://open.spotify.com/embed/track/abc");
  view.rerender(<MusicLinkChip link={{ provider: "spotify", url: "https://evil.example/x" }} />);
  expect(document.querySelector("iframe")).toBeNull();
  expect(screen.queryByRole("link")).toBeNull();
});

it("only one linked song plays at a time; the others wait with a tap-to-play placeholder", () => {
  render(<><MusicLinkChip link={{ provider: "spotify", url: "https://open.spotify.com/track/one" }} /><MusicLinkChip link={{ provider: "spotify", url: "https://open.spotify.com/track/two" }} /></>);
  const srcs = () => Array.from(document.querySelectorAll("iframe")).map((f) => f.getAttribute("src"));
  expect(srcs()).toEqual(["https://open.spotify.com/embed/track/two"]);
  fireEvent.click(screen.getByRole("button", { name: /spotify/i }));
  expect(srcs()).toEqual(["https://open.spotify.com/embed/track/one"]);
});

it("short and artist links that can't play in the app get an open-on-site button", () => {
  render(<MusicLinkChip link={{ provider: "soundcloud", url: "https://on.soundcloud.com/F4jFqlL1aGM89b91PF" }} />);
  expect(document.querySelector("iframe")).toBeNull();
  expect(screen.getByRole("link", { name: /listen on soundcloud/i })).toBeTruthy();
});

it("builds official player addresses and resolves short links safely", async () => {
  expect(musicEmbed({ provider: "spotify", url: "https://open.spotify.com/intl-de/track/abc123" })).toEqual({ src: "https://open.spotify.com/embed/track/abc123", height: 152 });
  expect(musicEmbed({ provider: "spotify", url: "https://open.spotify.com/artist/x" })).toBeNull();
  expect(musicEmbed({ provider: "soundcloud", url: "https://soundcloud.com/a/b" })?.src).toContain("w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2Fa%2Fb");
  const short = { provider: "soundcloud" as const, url: "https://on.soundcloud.com/F4" };
  const to = (location: string) => (async () => new Response(null, { status: 302, headers: { location } })) as unknown as typeof fetch;
  expect(await resolveShortMusicLink(short, to("https://soundcloud.com/a/b?x=1"))).toEqual({ provider: "soundcloud", url: "https://soundcloud.com/a/b" });
  expect(await resolveShortMusicLink(short, to("https://evil.example/x"))).toEqual(short);
  expect(await resolveShortMusicLink(short, (async () => { throw new Error("net"); }) as unknown as typeof fetch)).toEqual(short);
});

it("the picker explains good links, flags bad ones and can be cleared", () => {
  function Host() { const [v, setV] = useState(""); return <><MusicLinkPicker value={v} onChange={setV} /><output>{v}</output></>; }
  render(<QueryClientProvider client={new QueryClient()}><Host /></QueryClientProvider>);
  fireEvent.click(screen.getByRole("button", { name: "Link a SoundCloud or Spotify song" }));
  const input = screen.getByLabelText("SoundCloud or Spotify link");
  fireEvent.change(input, { target: { value: "https://example.com/x/y" } });
  expect(screen.getByRole("alert").textContent).toMatch(/isn't a SoundCloud or Spotify/);
  fireEvent.change(input, { target: { value: "https://soundcloud.com/a/b" } });
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByText(/open the song on SoundCloud/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Remove link" }));
  expect(screen.getByRole("button", { name: "Link a SoundCloud or Spotify song" })).toBeTruthy();
});

