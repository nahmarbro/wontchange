import { createFileRoute } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { StaffDashboardPanel } from "@/components/wontchange-v5-staff";
export const Route = createFileRoute("/_authenticated/appearance")({
  head: () => ({
    meta: [
      { title: "My colors — WONTCHANGE" },
      {
        name: "description",
        content: "Personal WONTCHANGE color schemes for staff and verified members.",
      },
      { property: "og:title", content: "My colors — WONTCHANGE" },
      {
        property: "og:description",
        content: "Personal WONTCHANGE color schemes for staff and verified members.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Appearance,
});
function Appearance() {
  const { userId } = Route.useRouteContext();
  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <h1 className="mb-6 font-display text-3xl">MY COLORS</h1>
      <StaffDashboardPanel Button={Button} supabase={supabase} currentUserId={userId} />
    </main>
  );
}
