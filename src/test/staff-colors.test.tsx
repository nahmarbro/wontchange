import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { StaffAppearance, StaffDashboardPanel } from "@/components/wontchange-v5-staff";

vi.mock("@/components/wontchange-v63-badges", () => ({
  BadgeUploadPanel: () => null,
  CustomVerificationBadge: () => null,
}));

it("applies a saved color scheme immediately and shows the result next to Save", async () => {
  const upsert = vi.fn().mockResolvedValue({ error: null });
  const supabase = {
    rpc: async (name: string) => ({ data: name === "wc61_theme_access" ? true : "admin" }),
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }),
      upsert,
    }),
  };
  const view = render(<>
    <StaffAppearance supabase={supabase} currentUserId="member" />
    <StaffDashboardPanel supabase={supabase} currentUserId="member" />
  </>);
  try {
    fireEvent.click(await screen.findByRole("radio", { name: "Ocean" }));
    expect(screen.getByLabelText("Color scheme preview")).toHaveStyle({ background: "#071A26" });
    fireEvent.click(screen.getByRole("button", { name: "Save my color scheme" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Color scheme saved and applied.");
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ scheme_id: "ocean" }));
    expect(document.documentElement.style.getPropertyValue("--background")).toBe("#071A26");

    expect(document.documentElement.style.getPropertyValue("--wc-explore-backdrop")).toContain("#071A26");
    expect(document.documentElement).toHaveClass("dark");

    upsert.mockResolvedValueOnce({ error: { message: "Permission denied." } });
    fireEvent.click(screen.getByRole("radio", { name: "Forest" }));
    fireEvent.click(screen.getByRole("button", { name: "Save my color scheme" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Permission denied.");
    expect(document.documentElement.style.getPropertyValue("--background")).toBe("#071A26");

    fireEvent.click(screen.getByRole("radio", { name: "Paper" }));
    fireEvent.click(screen.getByRole("button", { name: "Save my color scheme" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Color scheme saved and applied.");
    expect(document.documentElement).not.toHaveClass("dark");
    expect(document.documentElement.style.colorScheme).toBe("light");
  } finally {
    view.unmount();
  }
});
