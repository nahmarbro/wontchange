import { beforeEach, expect, it, vi } from "vitest";

// Handler-level authorization tests. They run the real server-function code against an in-memory
// stand-in for Supabase, so they prove who is allowed to do what without touching any real data.

type Row = Record<string, unknown>;
const OWNER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MOD = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const MEMBER = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const STRANGER = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const GROUP = "11111111-1111-4111-8111-111111111111";
const DIRECT = "22222222-2222-4222-8222-222222222222";
const OBJ = "33333333-3333-4333-8333-333333333333";
const pathFor = (user: string) => `${user}/${OBJ}.png`;

const state = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  removed: [] as string[],
  writes: 0,
  verdict: { allowed: true, needsReview: false } as Record<string, unknown>,
  inbox: [] as { id: string; kind: string; member_ids: string[] }[],
}));

function table(name: string) {
  const filters: [string, unknown][] = [];
  let inFilter: [string, unknown[]] | null = null;
  let action: "select" | "delete" | "upsert" = "select";
  let payload: Row | null = null;
  const matches = () =>
    (state.tables[name] ??= []).filter(
      (row) => filters.every(([k, v]) => row[k] === v) && (!inFilter || inFilter[1].includes(row[inFilter[0]])),
    );
  const run = () => {
    if (action === "delete") {
      state.writes++;
      const gone = new Set(matches());
      state.tables[name] = state.tables[name].filter((row) => !gone.has(row));
      return { data: null, error: null };
    }
    if (action === "upsert" && payload) {
      state.writes++;
      const rows = (state.tables[name] ??= []);
      const key = ["user_id", "chat_id"].filter((k) => k in payload!);
      const hit = rows.find((row) => key.every((k) => row[k] === payload![k]));
      if (hit) Object.assign(hit, payload);
      else rows.push({ ...payload });
      return { data: null, error: null };
    }
    if (name === 'wc_chat_backgrounds') console.log('DEBUGSEL', JSON.stringify(filters), JSON.stringify(matches()));
    return { data: matches(), error: null };
  };
  const builder: Record<string, unknown> = {
    select: () => builder,
    eq: (k: string, v: unknown) => (filters.push([k, v]), builder),
    in: (k: string, v: unknown[]) => ((inFilter = [k, v]), builder),
    delete: () => ((action = "delete"), builder),
    upsert: (row: Row) => ((action = "upsert"), (payload = row), builder),
    maybeSingle: async () => ({ data: (run().data as Row[] | null)?.[0] ?? null, error: null }),
    single: async () => ({ data: (run().data as Row[] | null)?.[0] ?? null, error: null }),
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(run()).then(resolve),
  };
  return builder;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: table,
    storage: {
      from: () => ({
        remove: async (paths: string[]) => (console.log('DEBUGRM', JSON.stringify(paths)), state.removed.push(...paths), { error: null }),
        createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://signed.test/${path}` }, error: null }),
      }),
    },
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/chat-background-review.server", () => ({ readBackgroundForReview: async () => [{ url: "data:image/png;base64,AA" }] }));
vi.mock("@/lib/moderation.server", () => ({ moderate: async () => state.verdict }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { middleware: () => builder, inputValidator: () => builder, handler: (handler: unknown) => handler };
    return builder;
  },
}));

import * as groups from "@/lib/group-pictures.functions";
import * as backgrounds from "@/lib/chat-backgrounds.functions";

type Handler = (args: { data: Record<string, unknown>; context: unknown }) => Promise<unknown>;
const call = (fn: unknown, userId: string, data: Record<string, unknown>) =>
  (fn as Handler)({
    data,
    context: { userId, supabase: { rpc: async () => ({ data: state.inbox.filter((room) => room.member_ids.includes(userId)), error: null }) } },
  });

beforeEach(() => {
  state.removed = [];
  state.writes = 0;
  state.verdict = { allowed: true, needsReview: false };
  state.inbox = [
    { id: GROUP, kind: "group", member_ids: [OWNER, MOD, MEMBER] },
    { id: DIRECT, kind: "direct", member_ids: [OWNER, MEMBER] },
  ];
  state.tables = {
    wc3_chats: [{ id: GROUP, creator_id: OWNER }],
    wc_group_roles: [{ chat_id: GROUP, user_id: MOD, role: "moderator" }],
    wc_group_settings: [],
    wc_group_pictures: [],
    wc_chat_backgrounds: [],
    profiles: [OWNER, MOD, MEMBER, STRANGER].map((id) => ({ id, username: `u${id[0]}`, suspended: false })),
  };
});

const setPicture = (user: string, chatId = GROUP, photoPath = pathFor(user)) => call(groups.setGroupPicture, user, { chatId, photoPath });

it("lets the creator, a moderator and (by default) a member set the group picture", async () => {
  for (const user of [OWNER, MOD, MEMBER]) await expect(setPicture(user)).resolves.toEqual({ ok: true });
  expect(state.tables.wc_group_pictures).toHaveLength(1);
});

it("stops ordinary members once the creator turns the member permission off, but not staff", async () => {
  await call(groups.setGroupPermissions, OWNER, { chatId: GROUP, membersCanChangePicture: false });
  await expect(setPicture(MEMBER)).rejects.toThrow(/permission/);
  await expect(call(groups.clearGroupPicture, MEMBER, { chatId: GROUP })).rejects.toThrow(/permission/);
  await expect(setPicture(MOD)).resolves.toEqual({ ok: true });
  await expect(setPicture(OWNER)).resolves.toEqual({ ok: true });
});

it("refuses people outside the group and direct chats, and deletes what they uploaded", async () => {
  await expect(setPicture(STRANGER)).rejects.toThrow(/not available/);
  expect(state.removed).toEqual([pathFor(STRANGER)]);
  await expect(setPicture(MEMBER, DIRECT)).rejects.toThrow(/Only group chats/);
  await expect(call(groups.getGroupAccess, STRANGER, { chatId: GROUP })).rejects.toThrow(/not available/);
  await expect(call(groups.clearGroupPicture, STRANGER, { chatId: GROUP })).rejects.toThrow(/not available/);
  await expect(call(groups.setGroupModerator, STRANGER, { chatId: GROUP, userId: MEMBER, moderator: true })).rejects.toThrow();
  expect(state.tables.wc_group_pictures).toHaveLength(0);
  expect(state.tables.wc_group_roles).toHaveLength(1);
});

it("never accepts, or deletes, a picture that lives in someone else's folder", async () => {
  await expect(setPicture(MEMBER, GROUP, pathFor(OWNER))).rejects.toThrow(/does not belong/);
  expect(state.removed).toEqual([]);
  expect(state.writes).toBe(0);
});

it("keeps rejected or unreviewable pictures out of the group and storage", async () => {
  state.verdict = { allowed: false, needsReview: true };
  await expect(setPicture(OWNER)).rejects.toThrow(/Safety review/);
  state.verdict = { allowed: false, needsReview: false, reasons: ["x"] };
  await expect(setPicture(OWNER)).rejects.toThrow();
  expect(state.tables.wc_group_pictures).toHaveLength(0);
  expect(state.removed).toEqual([pathFor(OWNER), pathFor(OWNER)]);
});

it("lets only the creator grant or remove moderators, and never change the creator", async () => {
  await expect(call(groups.setGroupModerator, MOD, { chatId: GROUP, userId: MEMBER, moderator: true })).rejects.toThrow(/creator/);
  await expect(call(groups.setGroupModerator, MEMBER, { chatId: GROUP, userId: MEMBER, moderator: true })).rejects.toThrow(/creator/);
  await expect(call(groups.setGroupModerator, OWNER, { chatId: GROUP, userId: STRANGER, moderator: true })).rejects.toThrow(/not in this group/);
  await expect(call(groups.setGroupModerator, OWNER, { chatId: GROUP, userId: OWNER, moderator: false })).rejects.toThrow(/already control/);
  await expect(call(groups.setGroupModerator, MOD, { chatId: GROUP, userId: OWNER, moderator: false })).rejects.toThrow();
  await call(groups.setGroupModerator, OWNER, { chatId: GROUP, userId: MEMBER, moderator: true });
  await expect(setPicture(MEMBER)).resolves.toEqual({ ok: true });
  await call(groups.setGroupModerator, OWNER, { chatId: GROUP, userId: MOD, moderator: false });
  expect(state.tables.wc_group_roles.map((row) => row.user_id)).toEqual([MEMBER]);
  await expect(call(groups.setGroupPermissions, MOD, { chatId: GROUP, membersCanChangePicture: false })).rejects.toThrow(/creator/);
});

it("shows the member list only to the creator", async () => {
  const owner = (await call(groups.getGroupAccess, OWNER, { chatId: GROUP })) as { members: { id: string; role: string }[] };
  expect(owner.members.find((m) => m.id === OWNER)?.role).toBe("owner");
  expect(owner.members.find((m) => m.id === MOD)?.role).toBe("moderator");
  expect(owner.members.find((m) => m.id === MEMBER)?.role).toBe("member");
  for (const user of [MOD, MEMBER]) {
    expect(((await call(groups.getGroupAccess, user, { chatId: GROUP })) as { members: unknown[] }).members).toEqual([]);
  }
});

it("only returns picture links for groups the person belongs to", async () => {
  await setPicture(OWNER);
  const mine = (await call(groups.getGroupPictures, MEMBER, { chatIds: [GROUP, DIRECT] })) as { pictures: Record<string, string> };
  expect(Object.keys(mine.pictures)).toEqual([GROUP]);
  expect(await call(groups.getGroupPictures, STRANGER, { chatIds: [GROUP] })).toEqual({ pictures: {} });
});

it("keeps each person's chat background private to them and to members of that chat", async () => {
  const set = (user: string, chatId = GROUP) => call(backgrounds.setChatBackground, user, { chatId, photoPath: pathFor(user) });
  await expect(set(MEMBER)).resolves.toEqual({ ok: true });
  await expect(set(STRANGER)).rejects.toThrow(/not available/);
  expect(state.removed).toEqual([pathFor(STRANGER)]);
  await expect(call(backgrounds.setChatBackground, MEMBER, { chatId: GROUP, photoPath: pathFor(OWNER) })).rejects.toThrow(/does not belong/);
  expect(await call(backgrounds.getChatBackground, OWNER, { chatId: GROUP })).toEqual({ url: null });
  expect(await call(backgrounds.getChatBackground, STRANGER, { chatId: GROUP })).toEqual({ url: null });
  expect(((await call(backgrounds.getChatBackground, MEMBER, { chatId: GROUP })) as { url: string }).url).toContain(pathFor(MEMBER));
  await call(backgrounds.clearChatBackground, OWNER, { chatId: GROUP });
  expect(state.tables.wc_chat_backgrounds).toHaveLength(1);
  await call(backgrounds.clearChatBackground, MEMBER, { chatId: GROUP });
  expect(state.tables.wc_chat_backgrounds).toHaveLength(0);
});

it("replaces a background by deleting the old file, and blocks suspended accounts", async () => {
  const other = `${MEMBER}/${"44444444-4444-4444-8444-444444444444"}.gif`;
  console.log('DEBUGA', JSON.stringify(state.tables.wc_chat_backgrounds), JSON.stringify(state.removed));
  await call(backgrounds.setChatBackground, MEMBER, { chatId: GROUP, photoPath: pathFor(MEMBER) });
  console.log('DEBUGB', JSON.stringify(state.tables.wc_chat_backgrounds), JSON.stringify(state.removed));
  await call(backgrounds.setChatBackground, MEMBER, { chatId: GROUP, photoPath: other });
  console.log('DEBUG', JSON.stringify(state.removed), JSON.stringify(state.tables.wc_chat_backgrounds));
  expect(state.removed).toEqual([pathFor(MEMBER)]);
  expect(state.tables.wc_chat_backgrounds).toHaveLength(1);
  state.tables.profiles.find((p) => p.id === MEMBER)!.suspended = true;
  await expect(call(backgrounds.setChatBackground, MEMBER, { chatId: GROUP, photoPath: pathFor(MEMBER) })).rejects.toThrow(/active profile/);
});
