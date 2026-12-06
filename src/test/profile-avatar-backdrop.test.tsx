import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ProfileAvatar } from "@/components/ProfileBits";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/components/wontchange-v63-badges", () => ({ CustomVerificationBadge: () => null }));

it("shows the entire PNG over the profile background without an opaque circle", () => {
  const src = "https://example.com/avatars/cutout.PNG?token=123";
  const { rerender } = render(<ProfileAvatar src={src} name="Member" blendWithBackdrop />);
  const image = screen.getByAltText("Member's profile picture");
  expect(image).toHaveClass("object-contain");
  expect(image.parentElement).toHaveClass("bg-transparent");
  expect(image.parentElement).not.toHaveClass("rounded-full");

  rerender(<ProfileAvatar src={src} name="Member" />);
  expect(image).toHaveClass("object-cover");
  expect(image.parentElement).toHaveClass("rounded-full", "bg-card");
});

 it.each(["cutout.apng", "cutout.webp", "cutout.gif", "blob:preview"])("keeps %s transparent over a backdrop", (src) => {
  render(<ProfileAvatar src={src} name="Member" blendWithBackdrop />);
  expect(screen.getByAltText("Member\x27s profile picture").parentElement).toHaveClass("bg-transparent");
});
