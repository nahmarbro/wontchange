import { expect, it, vi } from "vitest";
import { getAppAnnouncement, publishAppAnnouncement } from "@/lib/posts.functions";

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

it("publishes directly only for an active owner", async () => {
  const insert = vi.fn().mockResolvedValue({ error: null });
  const profile = vi.fn().mockResolvedValue({ data: { suspended: true }, error: null });
  from.mockImplementation((table: string) => table === "profiles"
    ? { select: () => ({ eq: () => ({ maybeSingle: profile }) }) }
    : { insert },
  );
  const rpc = vi.fn().mockResolvedValue({ data: false, error: null });
  type PublishHandler = (options: {
    data: { text: string };
    context: { userId: string; supabase: { rpc: typeof rpc } };
  }) => Promise<{ ok: boolean }>;
  const publish = publishAppAnnouncement as unknown as PublishHandler;
  const request = { data: { text: "New videos" }, context: { userId: "owner-1", supabase: { rpc } } };
  expect((await publish(request)).ok).toBe(false);
  expect(profile).not.toHaveBeenCalled();

  rpc.mockResolvedValue({ data: true, error: null });
  expect((await publish(request)).ok).toBe(false);
  expect(insert).not.toHaveBeenCalled();

  profile.mockResolvedValue({ data: { suspended: false }, error: null });
  expect((await publish(request)).ok).toBe(true);
  expect(rpc).toHaveBeenCalledWith("wc_is_owner", { _uid: "owner-1" });
  expect(insert).toHaveBeenCalledWith({
    user_id: "owner-1", kind: "post", caption: "New videos\n\n#appupdate",
    hashtags: ["appupdate"], status: "published",
  });
});
