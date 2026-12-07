// Group profile pictures and who may change them.
export const GROUP_PICTURE_BUCKET = "group-pictures";
export type GroupRole = "owner" | "moderator" | "member";

const STORED_OBJECT = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|gif)$/;
export const isStoredObjectPath = (path: string) => STORED_OBJECT.test(path);

/**
 * The group's creator (owner) and moderators can always change the picture.
 * Ordinary members can only while the owner leaves "members can change it" on.
 * Only the owner manages moderators and that setting.
 */
export function groupPermissions(role: GroupRole, membersCanChangePicture: boolean) {
  const staff = role === "owner" || role === "moderator";
  return {
    canChangePicture: staff || membersCanChangePicture,
    canManageRoles: role === "owner",
  };
}
