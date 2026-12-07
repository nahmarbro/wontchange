import { expect, it } from "vitest";
import { groupPermissions, isStoredObjectPath } from "@/lib/group-pictures";

it("lets the creator and moderators change the picture whatever the member setting", () => {
  for (const role of ["owner", "moderator"] as const) {
    expect(groupPermissions(role, true).canChangePicture).toBe(true);
    expect(groupPermissions(role, false).canChangePicture).toBe(true);
  }
});

it("lets ordinary members change the picture only while the creator allows it", () => {
  expect(groupPermissions("member", true).canChangePicture).toBe(true);
  expect(groupPermissions("member", false).canChangePicture).toBe(false);
});

it("lets only the creator manage moderators and group permissions", () => {
  expect(groupPermissions("owner", true).canManageRoles).toBe(true);
  expect(groupPermissions("moderator", true).canManageRoles).toBe(false);
  expect(groupPermissions("member", true).canManageRoles).toBe(false);
});

it("recognises only well-formed stored picture objects", () => {
  const id = "33333333-3333-3333-3333-333333333333";
  expect(isStoredObjectPath(`${id}/${id}.gif`)).toBe(true);
  expect(isStoredObjectPath(`${id}/../${id}.gif`)).toBe(false);
  expect(isStoredObjectPath(`${id}/${id}.svg`)).toBe(false);
  expect(isStoredObjectPath("")).toBe(false);
});
