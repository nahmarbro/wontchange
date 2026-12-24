import { useSyncExternalStore, type CSSProperties } from "react";
import { readableOn } from "./readable-on";

/** How somebody's name, picture and messages show up for everybody. Loaded once for the whole app (YourLook.tsx). */
export const NAMES = [["plain", "Plain"], ["bold", "Bold"], ["gothic", "Gothic"], ["pixel", "Pixel"], ["glow", "Glow"]] as const;
export const FRAMES = [["none", "None"], ["halo", "Halo"], ["square", "Square"], ["film", "Film"], ["chrome", "Chrome"]] as const;
export const BUBBLES = [["plain", "Plain"], ["round", "Round"], ["tail", "Tail"], ["box", "Box"], ["leaf", "Leaf"]] as const;
export const ROWS = { pin: "Won't change pin", highlights: "Highlights", eras: "Eras" } as const;
export const TABS = [["posts", "Posts"], ["pins", "Pins"], ["boards", "Boards"], ["guestbook", "Guestbook"]] as const;
export type RowName = keyof typeof ROWS;
export type LookPick = { id: string; name: (typeof NAMES)[number][0]; frame: (typeof FRAMES)[number][0]; bubble: (typeof BUBBLES)[number][0]; color: string | null; rows: RowName[]; tab: (typeof TABS)[number][0] };
export const PLAIN: Omit<LookPick, "id"> = { name: "plain", frame: "none", bubble: "plain", color: null, rows: ["pin", "highlights", "eras"], tab: "posts" };

let all = new Map<string, LookPick>();
const watching = new Set<() => void>();
export function setLooks(list: readonly LookPick[]) { all = new Map(list.map((l) => [l.id, l])); watching.forEach((tell) => tell()); }
export const lookFor = (id: string | null | undefined) => (id ? all.get(id) : undefined);
export const useLookPick = (id: string | null | undefined) => useSyncExternalStore((tell) => { watching.add(tell); return () => { watching.delete(tell); }; }, () => lookFor(id), () => undefined);

/** A picture's address has its owner's id in it, so frames show up wherever pictures do. */
export const ownerOfPicture = (src: string | null | undefined) => src?.match(/(?:^|avatars\/)([0-9a-f]{8}-[0-9a-f-]{27})\//)?.[1] ?? null;
export const nameClass = (look: Pick<LookPick, "name" | "color"> | undefined) => (look && (look.name !== "plain" || look.color) ? `wc-name-${look.name}` : "");
export const frameClass = (look: Pick<LookPick, "frame"> | undefined) => (look && look.frame !== "none" ? `wc-frame-${look.frame}` : "");
export const lookColor = (look: Pick<LookPick, "color"> | undefined) => (look?.color ? ({ "--look": look.color } as CSSProperties) : undefined);
const SHAPES = { plain: undefined, round: "24px", tail: "20px 20px 4px 20px", box: "4px", leaf: "22px 4px 22px 4px" } as const;
export const bubbleShape = (look: Pick<LookPick, "bubble"> | undefined): CSSProperties | undefined => (look && look.bubble !== "plain" ? { borderRadius: SHAPES[look.bubble] } : undefined);
/** The shape and color of somebody's messages. Words are always dark or light enough to read. */
export const bubbleStyle = (look: Pick<LookPick, "bubble" | "color"> | undefined): CSSProperties | undefined => (look ? { ...bubbleShape(look), ...(look.color ? { background: look.color, color: readableOn(look.color) } : {}) } : undefined);
