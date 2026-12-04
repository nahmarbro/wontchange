
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { supabase } from "./config";

export type StaffStyle = {
  user_id: string;
  badge_symbol: string;
  badge_color: string;
  name_color: string;
};

const Ctx = createContext<{
  map: Record<string, StaffStyle>;
  reload: () => Promise<void>;
}>({
  map: {},
  reload: async () => {},
});

export function StaffProvider({ children }: { children: ReactNode }) {
  const [map, setMap] = useState<Record<string, StaffStyle>>({});

  const reload = async () => {
    const { data, error } = await supabase
      .from("wc_staff_public")
      .select("*");

    if (error) {
      console.error("Could not load staff styles:", error.message);
      return;
    }

    setMap(
      Object.fromEntries(
        (data ?? []).map((s: StaffStyle) => [s.user_id, s])
      )
    );
  };

  useEffect(() => {
    void reload();
  }, []);

  return (
    <Ctx.Provider value={{ map, reload }}>
      {children}
    </Ctx.Provider>
  );
}

export const useStaff = () => useContext(Ctx);

export function StaffName({
  userId,
  name,
  showRegularVerified = false,
}: {
  userId: string;
  name: string;
  showRegularVerified?: boolean;
}) {
  const s = useStaff().map[userId];

  return (
    <span
      className="wc-name"
      style={s ? { color: s.name_color } : undefined}
    >
      <span>{name}</span>

      {s ? (
        <span
          className="wc-badge"
          style={{ color: s.badge_color }}
          title="Staff"
        >
          {s.badge_symbol}
        </span>
      ) : showRegularVerified ? (
        <span
          className="wc-badge"
          style={{ color: "var(--wc-accent)" }}
        >
          ✔
        </span>
      ) : null}
    </span>
  );
}
