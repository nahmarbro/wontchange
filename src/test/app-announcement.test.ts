import { expect, it, vi } from "vitest";
import { getAppAnnouncement } from "@/lib/posts.functions";

const { from } = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from } }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (handler: unknown) => handler,
    };
    return builder;
  },
}));

it("limits app announcements to published posts from active admins", async () => {
  const role = vi.fn().mockResolvedValue({ data: [{ user_id: "admin-1" }], error: null });
  const announcement = { caption: "New videos! #appupdate", created_at: "2026-12-06" };
  const posts = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    contains: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: announcement, error: null }),
  };
  from.mockImplementation((table: string) => table === "user_roles" ? { select: () => ({ eq: role }) } : posts);

  expect(await getAppAnnouncement()).toEqual(announcement);
  expect(role).toHaveBeenCalledWith("role", "admin");
  expect(posts.in).toHaveBeenCalledWith("user_id", ["admin-1"]);
  expect(posts.eq).toHaveBeenCalledWith("status", "published");
  expect(posts.eq).toHaveBeenCalledWith("kind", "post");
  expect(posts.eq).toHaveBeenCalledWith("profiles.suspended", false);
  expect(posts.contains).toHaveBeenCalledWith("hashtags", ["appupdate"]);
  expect(posts.limit).toHaveBeenCalledWith(1);
});
