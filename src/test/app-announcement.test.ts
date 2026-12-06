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
  const announcement = { id: "announcement-1", caption: "New videos! #appupdate", created_at: "2026-12-06", expires_at: "2099-01-01T00:00:00Z" };
  const posts = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    contains: vi.fn().mockReturnThis(),
    not: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: announcement, error: null }),
  };
  from.mockImplementation((table: string) => table === "user_roles" ? { select: () => ({ eq: role }) } : posts);

  expect(await getAppAnnouncement()).toEqual({
    id: announcement.id, createdAt: announcement.created_at, expiresAt: announcement.expires_at, text: "New videos!",
  });
  posts.maybeSingle.mockResolvedValueOnce({ data: { ...announcement, expires_at: "2000-01-01T00:00:00Z" }, error: null });
  expect(await getAppAnnouncement()).toMatchObject({ id: announcement.id, text: null });
  expect(role).toHaveBeenCalledWith("role", "admin");
  expect(posts.in).toHaveBeenCalledWith("user_id", ["admin-1"]);
  expect(posts.eq).toHaveBeenCalledWith("status", "published");
  expect(posts.eq).toHaveBeenCalledWith("kind", "post");
  expect(posts.eq).toHaveBeenCalledWith("profiles.suspended", false);
  expect(posts.contains).toHaveBeenCalledWith("hashtags", ["appupdate"]);
  expect(posts.not).toHaveBeenCalledWith("expires_at", "is", null);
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
  const now = new Date("2026-12-06T00:00:00Z").getTime();
  const clock = vi.spyOn(Date, "now").mockReturnValue(now);
  try {
    expect((await publish(request)).ok).toBe(true);
  } finally {
    clock.mockRestore();
  }
  expect(rpc).toHaveBeenCalledWith("wc_is_owner", { _uid: "owner-1" });
  expect(insert).toHaveBeenCalledWith({
    user_id: "owner-1", kind: "post", caption: "New videos\n\n#appupdate",
    hashtags: ["appupdate"], status: "published", expires_at: "2026-12-06T03:00:00.000Z",
  });
});
