import { render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ProfileAvatar } from "@/components/ProfileBits";
const { detect } = vi.hoisted(() => ({ detect: vi.fn() }));
vi.mock("@/lib/avatar-transparency", () => ({ detectAvatarCutout: detect }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/components/wontchange-v63-badges", () => ({ CustomVerificationBadge: () => null }));
it.each(["cutout.png","cutout.apng","cutout.webp","cutout.gif","blob:preview"])("preserves verified transparent %s", async src => {
  detect.mockResolvedValue(true);
  render(<ProfileAvatar src={src} name="Member" blendWithBackdrop />);
  const image = screen.getByAltText("Member's profile picture");
  await waitFor(() => expect(image).toHaveClass("object-contain"));
  expect(image.parentElement).toHaveClass("bg-transparent");
  expect(image.parentElement).not.toHaveClass("rounded-full");
  expect(image).toHaveAttribute("src",src);
});
it.each(["opaque.png","opaque.gif","photo.jpg"])("clips opaque %s even over a backdrop", async src => {
  detect.mockResolvedValue(false);
  render(<ProfileAvatar src={src} name="Member" blendWithBackdrop />);
  const image = screen.getByAltText("Member's profile picture");
  await waitFor(() => expect(detect).toHaveBeenCalledWith(src));
  expect(image).toHaveClass("object-cover");
  expect(image.parentElement).toHaveClass("rounded-full","bg-card");
});
