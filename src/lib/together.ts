export type Person = { id: string; username: string; avatar_url: string | null };
export type Plan = { id: string; title: string; starts_at: string; is_public: boolean; host: Person; mine: boolean; going: number; joined: boolean };
export type Guestbook = { can_sign: boolean; entries: { id: string; body: string; at: string; by: Person; can_remove: boolean }[] } | null;
export type Capsule = { id: string; by: Person; mine: boolean; opens_at: string; at: string; open: boolean; body: string | null; photo: string | null; can_remove: boolean };
export type Mail = {
  inbox: { id: string; by: Person; here: boolean; read: boolean; at: string; body: string | null }[];
  sent: { id: string; to: Person; here: boolean; arrives_at: string; at: string; body: string }[];
  friends: Person[];
};
export type Chain = { id: string; topic: string; by: Person; can_add: boolean; links: { id: string; by: Person; photo: string | null; caption: string; can_remove: boolean }[] | null };
export type Doodle = { version: number; photo: string | null; by: Person | null } | null;
export type Blind = { id: string; body: string; photo: string | null; at: string; mine: boolean; vote: boolean | null; by: Person | null; yes: number | null; no: number | null; can_remove: boolean };
export type Reads = { plans: Plan[]; guestbook: Guestbook; capsules: Capsule[]; mail: Mail; chains: Chain[]; doodle: Doodle; blind: Blind[] };

export const NEWER = "Someone else just drew here.";
export const TABS = ["blind", "chains", "mail", "capsules"] as const;
export type Tab = (typeof TABS)[number];
