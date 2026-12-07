import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { parseMusicLink } from "@/lib/music-links";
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

it("shows a tap-through button that opens the real site, and nothing for a bad link", () => {
  const view = render(<MusicLinkChip link={{ provider: "spotify", url: "https://open.spotify.com/track/abc" }} />);
  const a = screen.getByRole("link", { name: /listen on spotify/i });
  expect(a.getAttribute("href")).toBe("https://open.spotify.com/track/abc");
  expect(a.getAttribute("target")).toBe("_blank");
  expect(a.getAttribute("rel")).toContain("noopener");
  view.rerender(<MusicLinkChip link={{ provider: "spotify", url: "https://evil.example/x" }} />);
  expect(screen.queryByRole("link")).toBeNull();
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

