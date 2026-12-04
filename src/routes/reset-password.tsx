// Copy to src/routes/reset-password.tsx in YOUR existing TanStack app.
import { createFileRoute, Link } from '@tanstack/react-router';
import { supabase } from '@/integrations/supabase/client';
import { ResetPasswordForm } from '@/components/wontchange-all-in-one';
export const Route = createFileRoute('/reset-password')({
  head: () => ({ meta: [
    { title: 'Reset your password — WONTCHANGE' },
    { name: 'description', content: 'Choose a new password for your WONTCHANGE account using your email recovery link.' },
    { property: 'og:title', content: 'Reset your password — WONTCHANGE' },
    { property: 'og:description', content: 'Recover access to your WONTCHANGE account securely.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ] }),
  component: ResetPasswordPage,
});
function ResetPasswordPage() {
  return <main className="mx-auto w-full max-w-md px-4 py-10">
    <h1 className="mb-6 text-2xl font-bold text-foreground">RESET PASSWORD.</h1>
    <ResetPasswordForm client={supabase} />
    <Link to="/" className="mt-6 inline-block text-sm text-muted-foreground hover:text-foreground">Back to WONTCHANGE</Link>
  </main>;
}
