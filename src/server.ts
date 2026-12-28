import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { APP_LINKS_PATH, appLinks } from "./lib/app-links";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

type RuntimeProcess = {
  env?: Record<string, string | undefined>;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// Cloudflare provides Worker bindings as the second fetch() argument. Ensure a
// process.env object exists, then copy the Supabase runtime bindings
// before importing the TanStack server bundle. Never return or serialize them.
function populateServerEnvironment(env: unknown): void {
  const bindings = env && typeof env === "object" ? (env as Record<string, unknown>) : {};
  const runtimeGlobal = globalThis as typeof globalThis & { process?: RuntimeProcess };
  let runtimeProcess = runtimeGlobal.process;

  if (!runtimeProcess || typeof runtimeProcess !== "object") {
    runtimeProcess = { env: {} };
    Object.defineProperty(runtimeGlobal, "process", {
      configurable: true,
      writable: true,
      value: runtimeProcess,
    });
  }

  if (!runtimeProcess.env || typeof runtimeProcess.env !== "object") {
    runtimeProcess.env = {};
  }

  for (const key of ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SERVICE_ROLE_KEY"] as const) {
    const value = bindings[key];
    if (typeof value === "string" && value.length > 0) {
      runtimeProcess.env[key] = value;
    }
  }
}

// h3 can swallow an in-handler throw into a generic JSON 500 response. Recover
// the original captured error so Cloudflare logs retain the useful detail.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

// Hosting compresses responses at the edge. Do not compress or set
// content-encoding in this Worker.
export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      if (new URL(request.url).pathname === APP_LINKS_PATH) return appLinks();
      populateServerEnvironment(env);
      const bindings = env && typeof env === "object" ? env as Record<string, unknown> : {};
      const { configureWorkersSafetyAI } = await import("./lib/moderation.server");
      configureWorkersSafetyAI(bindings.AI);
      if (new URL(request.url).pathname.startsWith("/api/video/")) {
        const { handleVideo } = await import("./lib/videos.server");
        const wait = ctx as { waitUntil?: (work: Promise<unknown>) => void } | undefined;
        return await handleVideo(request, bindings.VIDEOS as import("./lib/videos.server").VideoBucket | undefined, (work) => wait?.waitUntil?.(work));
      }
      if (new URL(request.url).pathname === "/api/phone-share") return await (await import("./lib/phone-share.server")).handlePhoneShare(request);
      if (new URL(request.url).pathname === "/api/live-voice") return await (await import("./lib/phone-share.server")).handleLiveVoice(request);
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
