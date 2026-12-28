// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  // Nitro writes this into the generated Wrangler config used by Cloudflare's preview command.
  // Keep Preview configuration separate from the Production settings.
  nitro: {
    cloudflare: {
      wrangler: {
        // Cloudflare normally keeps bindings on the Worker env object. This compatibility
        // flag also exposes those bindings through process.env, which the existing
        // server-side Supabase integration reads.
        compatibility_flags: ["nodejs_compat", "nodejs_compat_populate_process_env"],
        previews: {},
        // Workers AI (free daily allowance) reviews chat background and group pictures.
        ai: { binding: "AI" },
        // Copies of videos, because downloads from here are free. See src/lib/videos.server.ts.
        r2_buckets: [{ binding: "VIDEOS", bucket_name: "wontchange-videos" }],
      },
    },
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
