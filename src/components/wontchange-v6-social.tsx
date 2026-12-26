import { clipEnded } from "@/lib/song-clip";
import { detectAvatarCutout } from "@/lib/avatar-transparency";
import { bubbleStyle, lookFor } from "@/lib/looks";
import { StickerChips, StickerChoices } from "@/components/Stickers";
import { QuoteButton } from "@/components/QuoteWall";
import { MUSIC_ACCEPT, musicUploadMime } from "@/lib/upload-media";
import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowLeftRight, ArrowUp, Flag, ImagePlus, Mic, Pin, Reply, Smile, SmilePlus, Square, SquarePen, Users } from "lucide-react";
import { ago } from "@/lib/ago";
import type { Client, PersonOption, Track } from "./wontchange-all-in-one";
import { StaffIdentity } from "./wontchange-v5-staff";
import { ChatMedia, MediaPreview, CHAT_MEDIA_TYPES, sendChatMedia, prepareChatMedia } from "./wontchange-v64-media";
export type ButtonComponent = React.ComponentType<React.ButtonHTMLAttributes<HTMLButtonElement>>;
// Standalone host adapter. Pass the app's design-system Button if desired.
const NativeButton: ButtonComponent = (props) => <button {...props} />;
type Base = { client?: Client; supabase?: Client; Button?: ButtonComponent };
const dbFor = (p: Base): Client => p.supabase ?? p.client;
export function check(error: unknown): void {
  if (error)
    throw new Error(
      typeof error === "object" && "message" in error ? String(error.message) : "Please try again.",
    );
}
const message = (e: unknown) => (e instanceof Error ? e.message : "Please try again.");
const emit = (name: string) => window.dispatchEvent(new Event(`wc6:${name}`));
function useAction() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const pending = useRef(false);
  const run = async (fn: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(message(e));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return { busy, error, run };
}
function ErrorLine({ text }: { text: string }) {
  return text ? (
    <p role="alert" className="wc6-error">
      {text}
    </p>
  ) : null;
}
export function Surface({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`wc6 ${className}`}>
      <style>{CSS}</style>
      {children}
    </div>
  );
}
const CSS = `
.wc6 .wc64-media img,.wc6 .wc64-media video{display:block;width:100%;max-width:360px;max-height:360px;object-fit:contain;border-radius:6px;margin-top:8px}.wc6 .wc64-preview{padding:8px 12px}.wc6 .wc64-preview img,.wc6 .wc64-preview video{display:block;width:100%;max-width:160px;height:100px;object-fit:contain}.wc6 .wc64-file{display:none}.wc6 .wc64-pending{padding:8px 12px;overflow-wrap:anywhere}.wc6 .wc6-composer{gap:8px}.wc6 .wc6-composer .wc6-icon{width:32px;height:36px}
.wc6{--wc6-bg:var(--background,#101114);--wc6-fg:var(--foreground,#f4f5f7);--wc6-muted:var(--muted-foreground,#a9aab2);--wc6-line:var(--border,#303239);--wc6-card:var(--card,#202228);--wc6-accent:var(--primary,#f4f5f7);--wc6-on-accent:var(--primary-foreground,#101114);--wc6-danger:var(--destructive,#ef6678);color:var(--wc6-fg);font:inherit;letter-spacing:0;min-width:0}
.wc6 *{box-sizing:border-box}.wc6 button{font:inherit;cursor:pointer;color:inherit;background:none;border:0}.wc6 button:disabled{opacity:.5;cursor:wait}.wc6 button:focus-visible,.wc6 input:focus-visible,.wc6 textarea:focus-visible{outline:2px solid var(--wc6-accent);outline-offset:3px}
.wc6 .wc6-action{border:1px solid var(--wc6-line);border-radius:6px;padding:8px 12px;font-size:13px}.wc6 .wc6-primary{background:var(--wc6-accent);color:var(--wc6-on-accent)}.wc6 input:not([type=checkbox]):not([type=range]),.wc6 textarea{font:inherit;background:var(--wc6-bg);color:var(--wc6-fg);border:1px solid var(--wc6-line);border-radius:6px;padding:10px;min-width:0;width:100%}.wc6 .wc6-row{display:flex;align-items:center;gap:12px;min-width:0}.wc6 .wc6-grow{flex:1;min-width:0}.wc6 .wc6-muted{color:var(--wc6-muted);font-size:12px}.wc6 .wc6-error{color:var(--wc6-danger);font-size:13px}.wc6 .wc6-avatar{width:40px;height:40px;flex-shrink:0;border-radius:50%;object-fit:cover;background:var(--wc6-card);display:grid;place-items:center}.wc6 .wc6-list{display:grid;gap:16px;padding:12px 0}.wc6 .wc6-tabs{display:flex;gap:20px;border-bottom:1px solid var(--wc6-line);margin:18px 0}.wc6 .wc6-tabs button{padding:12px 0;font-weight:600}.wc6 .wc6-tabs button[aria-selected=true]{border-bottom:2px solid var(--wc6-fg)}.wc6 .wc6-comment{display:grid;grid-template-columns:40px minmax(0,1fr) auto;gap:12px;align-items:start}.wc6 .wc6-comment p{margin:0;overflow-wrap:anywhere;font-size:14px}.wc6 .wc6-comment-foot{display:flex;gap:12px;margin-top:6px;color:var(--wc6-muted);font-size:11px}.wc6 .wc6-composer{display:flex;gap:10px;align-items:center;padding:12px 0;border-top:1px solid var(--wc6-line)}.wc6 .wc6-composer input{border-radius:999px!important}.wc6 .wc6-track{padding:14px 0;border-bottom:1px solid var(--wc6-line)}.wc6 audio{width:100%;max-width:360px;height:34px;margin-top:8px}.wc6 .wc6-upload{display:grid;gap:10px;margin:16px 0}.wc6 .wc6-pins{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}.wc6 .wc6-pin{position:relative;min-width:0}.wc6 .wc6-pin img,.wc6 .wc6-pin video{width:100%;aspect-ratio:4/5;object-fit:cover;display:block}.wc6 .wc6-pin .wc6-action{position:absolute;top:6px;right:6px;background:var(--wc6-bg)}
.wc6.wc6-chat{position:fixed;inset: max(12px,env(safe-area-inset-top)) 16px max(16px,env(safe-area-inset-bottom));margin:auto;max-width:900px;height:min(760px,calc(100dvh - 40px));background:var(--wc6-bg);z-index:10000;border:1px solid var(--wc6-line);border-radius:8px;display:grid;grid-template-columns:310px minmax(0,1fr);overflow:hidden}.wc6 .wc6-inbox{border-right:1px solid var(--wc6-line);overflow-y:auto;padding:20px}.wc6 .wc6-chat-head{display:flex;align-items:center;gap:12px;padding:16px;border-bottom:1px solid var(--wc6-line)}.wc6 .wc6-chat-head h2{font-size:18px;font-weight:700;margin:0}.wc6 .wc6-inbox-item{display:flex;align-items:center;gap:14px;width:100%;text-align:left;padding:16px 0}.wc6 .wc6-inbox-item .wc6-avatar{width:54px;height:54px}.wc6 .wc6-preview{display:block;font-size:13px;color:var(--wc6-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:4px}.wc6 .wc6-dot{width:8px;height:8px;flex-shrink:0;border-radius:50%;background:var(--wc6-accent)}.wc6 .wc6-thread{display:flex;flex-direction:column;min-height:0;min-width:0}.wc6 .wc6-messages{flex:1;overflow-y:auto;padding:18px;display:flex;flex-direction:column;gap:12px}.wc6 .wc6-bubble{max-width:82%;align-self:flex-start;overflow-wrap:anywhere}.wc6 .wc6-bubble.mine{align-self:flex-end}.wc6 .wc6-bubble-body{background:var(--wc6-card);padding:10px 15px;border-radius:18px;font-size:14px;white-space:pre-wrap}.wc6 .mine .wc6-bubble-body{background:var(--wc6-accent);color:var(--wc6-on-accent)}.wc6 .wc6-thread .wc6-composer{padding:12px}.wc6 .wc6-thread-empty{margin:auto;padding:24px;text-align:center}.wc6 .wc6-emoji{display:flex;gap:10px;padding:8px 12px;overflow-x:auto}.wc6 .wc6-emoji button{font-size:20px}.wc6 .wc6-new{padding:20px;overflow-y:auto}.wc6 .wc6-back{display:none}.wc6 .wc6-icon{width:36px;height:36px;display:grid;place-items:center;flex-shrink:0;font-size:20px}
.wc6.wc61-embedded{position:relative;inset:auto;margin:0;max-width:none;width:100%;height:720px;max-height:calc(100dvh - 180px);z-index:auto}.wc6.wc61-embedded .wc6-tabs{gap:14px}.wc6.wc61-embedded .wc6-tabs button{font-size:12px}
@media(max-width:640px){.wc6.wc61-embedded{inset:auto;min-height:420px;height:calc(100dvh - 150px)}.wc6.wc6-chat{inset:env(safe-area-inset-top) 0 env(safe-area-inset-bottom);height:auto;max-height:none;border-radius:0;grid-template-columns:minmax(0,1fr)}.wc6 .wc6-inbox{border:0}.wc6 .wc6-back{display:grid}.wc6.wc6-chat[data-thread=true] .wc6-inbox{display:none}.wc6.wc6-chat[data-thread=false] .wc6-thread{display:none}.wc6 .wc6-pins{grid-template-columns:repeat(2,minmax(0,1fr))}.wc6 .wc6-rating{flex-wrap:wrap}.wc6 .wc6-rating input{max-width:150px}}
/* v7 layout fixes: shadcn Button forces h-9 (36px), which made 54px inbox rows overlap. */
.wc6 .wc6-inbox{display:flex;flex-direction:column;gap:8px}.wc6 .wc6-inbox>*{flex-shrink:0}.wc6 .wc6-inbox .wc6-action{align-self:flex-start;height:auto;min-height:40px}.wc6 .wc6-tabs button{height:auto}.wc6 .wc6-inbox-item{height:auto;min-height:76px;padding:12px 0;white-space:normal;justify-content:flex-start}.wc6 .wc6-inbox-item .wc6-grow{display:flex;flex-direction:column;gap:4px;text-align:left}.wc6 .wc6-inbox-item strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.wc6 .wc6-preview{margin-top:0}
.wc6 .wc6-messages{gap:18px;padding:18px 16px}.wc6 .wc6-bubble{display:flex;flex-direction:column;gap:6px;max-width:80%}.wc6 .wc6-bubble.mine{align-items:flex-end}.wc6 .wc6-bubble.grouped{margin-top:0}.wc6 .wc6-bubble .wc6-row{gap:8px}.wc6 .wc6-bubble .wc6-avatar{width:24px;height:24px;font-size:11px}.wc6 .wc6-bubble-body{padding:10px 14px;line-height:1.45}.wc6 .wc6-bubble time{padding-inline:6px}
/* Inbox refresh: preserve all existing chat actions and media behavior. */
.wc6.wc6-chat{border-radius:20px}
.wc6.wc6-chat.wc61-embedded{border:0;border-radius:0;background:transparent}
.wc6.wc6-chat .wc6-inbox{padding:12px 16px;gap:8px}
.wc6.wc6-chat .wc6-inbox>input{background:var(--wc6-card);border:0;border-radius:999px;padding:13px 17px;font-size:15px}
.wc6.wc6-chat .wc6-inbox> .wc6-row h2{font-size:20px;font-weight:700;letter-spacing:-.025em}
.wc6.wc6-chat .wc6-tabs{gap:8px;margin:6px 0;border:0}
.wc6.wc6-chat .wc6-tabs button{flex:1;border:0;box-shadow:none;background:transparent;color:var(--wc6-muted);border-radius:999px;padding:9px 10px;font-size:13px}
.wc6.wc6-chat .wc6-tabs button[aria-selected=true]{background:var(--wc6-card);color:var(--wc6-fg);border:0}
.wc6.wc6-chat .wc6-inbox>.wc6-action{border-radius:999px;min-height:32px;font-size:12px}
.wc6.wc6-chat .wc6-inbox-item{background:transparent;border:0;box-shadow:none;border-radius:16px;min-height:72px;padding:8px 4px;gap:13px;color:var(--wc6-fg)}
.wc6.wc6-chat .wc6-inbox-item:hover,.wc6.wc6-chat .wc6-inbox-item:focus-visible{background:var(--wc6-card)}
.wc6.wc6-chat .wc6-inbox-item .wc6-avatar{width:58px;height:58px}
.wc6.wc6-chat .wc6-inbox-item strong{font-size:15px;font-weight:600}
.wc6.wc6-chat .wc6-inbox-item .wc6-preview{font-size:13px;font-weight:400}
.wc6.wc6-chat .wc6-inbox-item[data-unread=true] strong,.wc6.wc6-chat .wc6-inbox-item[data-unread=true] .wc6-preview{color:var(--wc6-fg);font-weight:700}
.wc6.wc6-chat .wc6-inbox-item[aria-current=true]{background:var(--wc6-card)}
.wc6.wc6-chat .wc6-chat-head{padding:12px 14px;gap:10px}
.wc6.wc6-chat .wc6-chat-head .wc6-icon{background:transparent;color:var(--wc6-fg);border:0;box-shadow:none;border-radius:50%}
.wc6.wc6-chat .wc6-messages{gap:12px;padding:14px}
.wc6.wc6-chat .wc6-bubble-body{border-radius:20px 20px 20px 6px;padding:10px 14px}
.wc6.wc6-chat .mine .wc6-bubble-body{border-radius:20px 20px 6px 20px}
.wc6.wc6-chat .wc6-bubble.grouped{margin-top:-5px}
.wc6.wc6-chat .wc6-bubble.grouped .wc6-bubble-body{border-radius:20px}
.wc6.wc6-chat .wc6-composer{gap:5px;padding:10px 8px max(10px,env(safe-area-inset-bottom))}
.wc6.wc6-chat .wc6-composer .wc6-icon{width:30px;height:36px;border:0;box-shadow:none;border-radius:50%;background:transparent;color:var(--wc6-fg)}
.wc6.wc6-chat .wc6-composer input[aria-label=Message]{background:var(--wc6-card);border:0}
@media(max-width:640px){.wc6.wc6-chat{border-radius:0}.wc6.wc6-chat.wc61-embedded[data-thread=false]{height:auto;max-height:none;min-height:0}.wc6.wc6-chat .wc6-inbox{padding:8px 6px}.wc6.wc6-chat.wc61-embedded[data-thread=false] .wc6-inbox{overflow:visible}}
/* Dedicated inbox and conversation layouts. */
.wc6.wc6-chat{grid-template-columns:minmax(0,1fr)}
.wc6.wc6-chat[data-thread=true]>.wc6-inbox{display:none}
.wc6.wc6-chat[data-thread=false]>.wc6-thread{display:none}
.wc6.wc6-chat .wc6-back{display:grid}
.wc6.wc6-chat .wc6-chat-head{position:sticky;top:0;z-index:2;background:var(--wc6-bg);flex-wrap:wrap}
.wc6.wc6-chat .wc6-chat-head h2{font-size:16px;overflow-wrap:anywhere}
.wc6.wc6-chat .wc6-composer{border-radius:26px;background:var(--wc6-card);margin:8px;flex-shrink:0;border:1px solid var(--wc6-line)}
.wc6.wc6-chat .wc6-composer input[aria-label=Message]{flex:1;width:0;background:transparent}
.wc6.wc6-chat .wc6-bubble-body{max-width:100%;overflow-wrap:anywhere}
.wc6 .wc65-quote{font-size:12px;opacity:.8;border-left:3px solid currentColor;padding:2px 8px;margin-bottom:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}.wc6 .wc65-reactions{display:flex;flex-wrap:wrap;gap:4px}.wc6 .wc65-chip{font-size:12px;padding:2px 8px;border-radius:999px;border:1px solid var(--wc6-line);background:var(--wc6-card)}.wc6 .wc65-chip[aria-pressed="true"]{border-color:var(--wc6-accent)}.wc6 .wc65-actions{display:flex;align-items:center;gap:8px}.wc6 .wc65-act{font-size:14px;opacity:.55;padding:0 4px}.wc6 .wc65-act:hover,.wc6 .wc65-act:focus-visible{opacity:1}.wc6 .wc65-picker{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:4px 8px;border:1px solid var(--wc6-line);border-radius:18px;background:var(--wc6-card)}.wc6 .wc65-picker button{font-size:18px}.wc6 .wc65-pins{display:grid;gap:4px;padding:6px 12px;border-bottom:1px solid var(--wc6-line);background:var(--wc6-card)}.wc6 .wc65-pin{display:flex;align-items:center;gap:8px;font-size:12px}.wc6 .wc65-pin-text{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.wc6 .wc65-replying{padding:6px 12px;font-size:12px;border-top:1px solid var(--wc6-line)}
@media(max-width:640px){.wc6.wc6-chat[data-thread=true].wc61-embedded{height:calc(100dvh - 150px);max-height:none;min-height:0}}
@media(prefers-reduced-motion:reduce){.wc6 *{scroll-behavior:auto!important}}
/* Private per-conversation background: fills the thread, scrim keeps messages readable. */
.wc6 .wc6-thread{position:relative;isolation:isolate}
.wc6 .wc6-thread>:not(.wc6-thread-bg){position:relative;z-index:1}
.wc6 .wc6-thread>.wc6-chat-head{position:sticky}
.wc6 .wc6-thread>.wc6-thread-bg{position:absolute;inset:0;z-index:0;overflow:hidden;pointer-events:none;background:#000}
.wc6 .wc6-thread-bg img{display:block;width:100%;height:100%;object-fit:cover}
.wc6 .wc6-thread-bg::after{content:"";position:absolute;inset:0;background:rgba(0,0,0,.55)}
.wc6 .wc6-thread-bg~.wc6-messages{color:#fff}
.wc6 .wc6-thread-bg~.wc6-messages .wc6-muted,.wc6 .wc6-thread-bg~.wc6-messages time{color:#ececf1;text-shadow:0 1px 2px rgba(0,0,0,.85)}
.wc6 .wc6-thread-bg~.wc6-messages .wc6-action{background:rgba(0,0,0,.65);color:#fff}
/* v84: a slicker inbox and thread. */
.wc6.wc6-chat .wc6-inbox> .wc6-row h2{font-family:var(--font-display);font-size:28px;font-weight:800;letter-spacing:-.02em;line-height:1}
.wc6.wc6-chat .wc6-inbox>.wc6-row .wc6-icon{width:44px;height:44px;border-radius:50%;background:var(--wc6-card);border:1px solid var(--wc6-line);transition:transform 150ms}
.wc6.wc6-chat .wc6-icon:active,.wc6.wc6-chat .wc6-inbox-item:active{transform:scale(.95)}
.wc6.wc6-chat .wc6-inbox>input{border:1px solid var(--wc6-line);height:48px;font-size:16px}
.wc6.wc6-chat .wc6-tabs{background:var(--wc6-card);border:1px solid var(--wc6-line);border-radius:999px;padding:4px;gap:0}
.wc6.wc6-chat .wc6-tabs button{min-height:40px;transition:background-color 200ms,color 200ms}
.wc6.wc6-chat .wc6-tabs button[aria-selected=true]{background:var(--wc6-fg);color:var(--wc6-bg)}
.wc6.wc6-chat .wc6-inbox-item{padding:9px 10px;border-radius:20px;transition:transform 150ms,background-color 150ms;animation:wc84-in 320ms cubic-bezier(.2,.8,.3,1) backwards}
.wc6.wc6-chat .wc6-inbox-item[data-unread=true]{background:var(--wc6-card)}
.wc6 .wc84-side{display:flex;flex-direction:column;align-items:flex-end;gap:6px;flex-shrink:0;font-size:12px;font-weight:400;color:var(--wc6-muted)}
.wc6 .wc84-count{min-width:22px;padding:0 7px;border-radius:999px;background:#ff4f9a;color:#000;font-size:12px;font-weight:700;line-height:22px;text-align:center}
.wc6 .wc84-pinned{display:inline;margin-left:6px;vertical-align:1px;width:12px!important;height:12px!important}
.wc6.wc6-chat .wc6-bubble-body{touch-action:manipulation}
.wc6 .wc84-day{align-self:center;margin:8px 0;padding:4px 12px;border-radius:999px;background:var(--wc6-card);color:var(--wc6-fg);font-size:12px}
.wc6.wc6-chat .wc6-chat-head h2{font-family:var(--font-display);font-weight:800}
.wc6.wc6-chat .wc6-chat-head .wc6-icon{width:40px;height:40px}
/* Phones: room for the name next to the call buttons. */
@media(max-width:640px){.wc6.wc6-chat .wc6-chat-head{gap:4px;padding:10px 8px;flex-wrap:nowrap}.wc6.wc6-chat .wc6-chat-head .wc6-icon{width:36px;height:40px}.wc6.wc6-chat .wc6-chat-head .wc6-grow{padding-left:4px}.wc6.wc6-chat .wc6-chat-head h2,.wc6.wc6-chat .wc6-chat-head .wc6-muted{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}}
.wc6.wc6-chat .wc6-bubble{animation:wc84-in 260ms cubic-bezier(.2,.8,.3,1) backwards}
.wc6.wc6-chat .wc6-bubble-body{position:relative;font-size:15px;padding:11px 15px;cursor:pointer}
.wc6 .wc65-actions{min-height:32px;overflow:hidden;transition:max-height 200ms,min-height 200ms,opacity 200ms;max-height:40px}
.wc6 .wc6-bubble[data-acts=false]:not(:focus-within) .wc65-actions{min-height:0;max-height:0;opacity:0;margin-top:-6px;pointer-events:none}
.wc6 .wc65-act{display:grid;place-items:center;min-width:32px;height:32px;opacity:.8;border-radius:50%}
.wc6 .wc65-chip{padding:4px 10px;transition:transform 150ms}.wc6 .wc65-chip:active{transform:scale(.88)}
.wc6 .wc65-chip[aria-pressed="true"]{background:var(--wc6-accent);color:var(--wc6-on-accent)}
.wc6 .wc65-picker{animation:wc84-pop 240ms cubic-bezier(.2,.9,.3,1.3)}.wc6.wc6-chat .wc6-inbox{border-right:0}
.wc6 .wc65-picker{gap:0}.wc6 .wc65-picker button{min-width:38px;height:40px;font-size:22px;transition:transform 120ms}.wc6 .wc65-picker button:active{transform:scale(1.35)}
.wc6 .wc84-heart{position:absolute;inset:auto auto 50% 50%;font-size:44px;line-height:1;pointer-events:none;animation:wc84-heart 700ms cubic-bezier(.2,.9,.3,1.2) forwards}
.wc6.wc6-chat .wc6-composer .wc6-icon{width:38px;height:40px}
.wc6.wc6-chat .wc6-composer input[aria-label=Message]{font-size:16px;padding:10px 4px}
.wc6.wc6-chat .wc6-composer .wc84-send{background:var(--wc6-accent);color:var(--wc6-on-accent);width:40px;transition:transform 150ms,opacity 150ms}.wc6.wc6-chat .wc6-composer .wc84-send:disabled{opacity:.35;transform:scale(.88)}
.wc6 .wc6-emoji button{min-width:40px;height:40px}
@keyframes wc84-in{from{opacity:0;transform:translateY(10px)}}
@keyframes wc84-pop{from{opacity:0;transform:scale(.7)}}
@keyframes wc84-heart{0%{opacity:0;transform:translate(-50%,50%) scale(.3)}30%,65%{opacity:1;transform:translate(-50%,50%) scale(1)}100%{opacity:0;transform:translate(-50%,-10%) scale(1.1)}}
@media(prefers-reduced-motion:reduce){.wc6 .wc6-inbox-item,.wc6 .wc6-bubble,.wc6 .wc65-picker{animation:none!important}.wc6 .wc84-heart{display:none}}
/* v88: chats with less in the way. One soft color for bubbles and fields, no lines, and the extras stay hidden until you ask. */
.wc6.wc6-chat{--wc88-soft:var(--secondary,#26282f)}
.wc6.wc6-chat .wc6-inbox>.wc6-row .wc6-icon{border:0;box-shadow:none;background:var(--wc88-soft)}
.wc6.wc6-chat .wc6-inbox>input{border:0;background:var(--wc88-soft)}
.wc6.wc6-chat .wc6-tabs{background:transparent;border:0;padding:0;gap:6px;margin:4px 0 2px}
.wc6.wc6-chat .wc6-tabs button{flex:0 0 auto;min-height:36px;padding:0 16px}
.wc6.wc6-chat .wc6-tabs button[aria-selected=true]{background:var(--wc6-fg);color:var(--wc6-bg)}
.wc6.wc6-chat .wc6-inbox-item,.wc6.wc6-chat .wc6-inbox-item[data-unread=true]{background:transparent;min-height:74px;padding:8px 6px}
.wc6.wc6-chat .wc6-inbox-item:hover,.wc6.wc6-chat .wc6-inbox-item:focus-visible{background:var(--wc88-soft)}
.wc6.wc6-chat .wc6-inbox-item .wc6-grow{gap:2px}.wc6.wc6-chat .wc6-inbox-item strong{font-size:16px}.wc6.wc6-chat .wc6-inbox-item .wc6-preview{font-size:14px}
.wc6.wc6-chat .wc6-chat-head{border-bottom:0;background:color-mix(in srgb,var(--wc6-bg) 82%,transparent);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);z-index:3}
.wc6.wc6-chat .wc6-chat-head>.wc6-grow{flex:1 1 0}.wc6.wc6-chat .wc6-chat-head h2{line-height:1.15}.wc6.wc6-chat .wc6-chat-head>.wc6-avatar{width:38px;height:38px}
.wc6 .wc88-tools{display:contents}
.wc6 .wc88-open{flex:1 0 100%;min-width:0;max-height:min(62dvh,520px);overflow-y:auto;overscroll-behavior:contain;border-radius:22px;background:var(--wc88-soft);padding:12px;animation:wc84-in 220ms cubic-bezier(.2,.8,.3,1)}
.wc6 .wc88-next{flex:1 0 100%;min-width:0;margin:0;border:0;border-radius:999px;background:var(--wc88-soft);padding:8px 14px}
.wc6 .wc88-open button{font-size:13px}.wc6 .wc88-open [role=group]{scrollbar-width:none}.wc6 .wc88-open [role=group] button{min-height:36px;padding:0 13px;white-space:nowrap}.wc6 .wc88-open [role=group] button[aria-pressed=true]{background:var(--wc6-fg);color:var(--wc6-bg)}
.wc6.wc6-chat span.wc6-avatar{background:var(--wc88-soft);font-weight:700}
.wc6 .wc88-rows{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.wc6 .wc88-row{display:flex;align-items:center;justify-content:center;gap:8px;min-width:0;height:44px;border:0;border-radius:14px;background:var(--wc6-bg);color:var(--wc6-fg);font-size:13px;font-weight:600;box-shadow:none}
.wc6 .wc65-pins{border:0;background:transparent;padding:0 12px 6px}.wc6 .wc65-pin{border-radius:14px;padding:7px 6px 7px 12px;background:color-mix(in srgb,var(--wc88-soft) 90%,transparent)}
.wc6.wc6-chat .wc6-messages{gap:0;padding:8px 12px 12px;overscroll-behavior:contain}
.wc6 .wc84-day{background:transparent;margin:18px 0 10px;padding:0;color:var(--wc6-muted);font-weight:500}
.wc6.wc6-chat .wc6-bubble{gap:0;max-width:78%;margin-top:14px}.wc6.wc6-chat .wc84-day+.wc6-bubble{margin-top:0}
.wc6.wc6-chat .wc6-bubble.grouped{margin-top:3px}
.wc6.wc6-chat .wc6-bubble-body{width:fit-content;background:var(--wc88-soft);padding:9px 14px;line-height:1.38;border-radius:20px}
.wc6.wc6-chat .mine .wc6-bubble-body{background:var(--wc6-accent);border-radius:20px}
.wc6.wc6-chat .wc6-bubble:not(.wc88-end) .wc6-bubble-body,.wc6.wc6-chat .wc6-bubble.grouped:not(.wc88-end) .wc6-bubble-body{border-bottom-left-radius:7px}
.wc6.wc6-chat .wc6-bubble.grouped .wc6-bubble-body{border-top-left-radius:7px}
.wc6.wc6-chat .wc6-bubble.mine:not(.wc88-end) .wc6-bubble-body,.wc6.wc6-chat .wc6-bubble.mine.grouped:not(.wc88-end) .wc6-bubble-body{border-radius:20px 20px 7px 20px}
.wc6.wc6-chat .wc6-bubble.mine.grouped .wc6-bubble-body{border-radius:20px 7px 20px 20px}
.wc6.wc6-chat .wc6-bubble.mine.grouped:not(.wc88-end) .wc6-bubble-body{border-radius:20px 7px 7px 20px}
.wc6.wc6-chat .wc88-who{padding-left:36px}.wc6 .wc88-name{padding:0 0 4px 14px;font-weight:600}
.wc6.wc6-chat .wc88-who .wc6-bubble-body>.wc6-avatar{position:absolute;left:-36px;bottom:0;width:28px;height:28px;font-size:12px;line-height:1;background:var(--wc88-soft);color:var(--wc6-fg)}
.wc6.wc6-chat .wc6-bubble .wc88-big,.wc6.wc6-chat .wc6-bubble.mine .wc88-big{background:transparent;padding:2px 0;font-size:44px;line-height:1.15}
.wc6.wc6-chat .wc6-bubble .wc88-photo{padding:0;background:transparent}.wc6 .wc88-photo .wc64-media img,.wc6 .wc88-photo .wc64-media video{margin-top:0;border-radius:inherit}.wc6 .wc88-photo .wc64-media{border-radius:inherit;overflow:hidden}.wc6.wc6-chat .grouped .wc88-photo{margin-top:4px}
.wc6 .wc64-media img,.wc6 .wc64-media video{border-radius:14px}
.wc6 .wc65-reactions{position:relative;z-index:1;margin:-7px 8px 2px;gap:3px}
.wc6 .wc65-chip{padding:0 7px;min-height:26px;line-height:22px;font-size:13px;border:2px solid var(--wc6-bg);background:var(--wc88-soft);color:var(--wc6-fg)}
.wc6 .wc65-chip[aria-pressed="true"]{border-color:var(--wc6-bg)}
.wc6 .wc65-quote{border-left-width:2px;padding:1px 8px;opacity:.7}
.wc6 .wc65-actions{gap:2px;padding:0 4px}.wc6 .wc6-bubble[data-acts=false]:not(:focus-within) .wc65-actions{margin-top:0}
.wc6 .wc6-bubble[data-last=true][data-acts=false]:not(:focus-within) .wc65-actions{min-height:22px;max-height:22px;opacity:1;gap:0}
.wc6 .wc6-bubble[data-last=true][data-acts=false]:not(:focus-within) .wc65-act{width:0;min-width:0;padding:0;opacity:0;overflow:hidden}
.wc6 .wc65-picker{border:0;background:var(--wc88-soft);border-radius:23px;padding:3px 8px;margin:4px 0;color:var(--wc6-fg)}.wc6 .wc65-picker[aria-label^="What"]{border-radius:18px;padding:6px}.wc6 .wc65-picker[aria-label^="What"] button{padding:0 10px}
.wc6 .wc6-thread>.wc6-error{margin:0;padding:0 18px 10px}
.wc6 .wc6-emoji{gap:2px}.wc6 .wc65-replying{border:0;margin:0 14px;padding:4px 4px 4px 12px;border-left:2px solid var(--wc6-fg);background:transparent}
.wc6.wc6-chat .wc6-composer{border:0;background:var(--wc88-soft);margin:4px 10px 10px;padding:4px;gap:0}
.wc6.wc6-chat .wc6-composer .wc6-icon{width:40px;height:40px}.wc6.wc6-chat .wc6-composer input[aria-label=Message]:focus-visible{outline:0}
.wc6.wc6-chat .wc6-composer:focus-within{box-shadow:0 0 0 1.5px color-mix(in srgb,var(--wc6-fg) 35%,transparent)}
.wc6.wc6-chat .wc6-composer .wc84-send{animation:wc84-pop 200ms cubic-bezier(.2,.9,.3,1.3)}
.wc6.wc6-chat .wc6-composer .wc88-rec{background:#ff4f9a;color:#000}
.wc6 .wc6-thread-bg~.wc6-messages .wc84-day{color:#fff;text-shadow:0 1px 3px #000}
.wc6 .wc6-thread-bg~.wc6-messages .wc65-act{color:#fff}.wc6 .wc6-thread-bg~.wc6-messages .wc6-bubble:not(.mine) .wc6-bubble-body{color:var(--wc6-fg)}
@media(max-width:640px){.wc6.wc6-chat .wc6-chat-head{flex-wrap:wrap;padding:8px}.wc6.wc6-chat[data-thread=true].wc61-embedded{height:calc(100dvh - 60px - env(safe-area-inset-top) - env(safe-area-inset-bottom))}}
@media(prefers-reduced-motion:reduce){.wc6 .wc88-open,.wc6.wc6-chat .wc6-composer .wc84-send{animation:none}}
`;
function Avatar({ label, src }: { label: string; src?: string | null }) {
  const [cutoutSrc, setCutoutSrc] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    if (src) void detectAvatarCutout(src).then(ok => { if (active) setCutoutSrc(ok ? src : null); });
    return () => { active = false; };
  }, [src]);
  return src && failedSrc !== src ? (
    <img className="wc6-avatar" src={src} alt={`${label}'s profile picture`} onError={() => setFailedSrc(src)} style={cutoutSrc === src ? { borderRadius: 0, objectFit: "contain", background: "transparent" } : undefined} />
  ) : (
    <span className="wc6-avatar" aria-label={`${label}'s profile picture`}>
      {label.replace(/^@/, "").slice(0, 1).toUpperCase()}
    </span>
  );
}
export async function resolvePeople(db: Client, ids: string[]): Promise<PersonOption[]> {
  if (!ids.length) return [];
  const r = await db.from("profiles").select("id,username,avatar_url").in("id", ids);
  check(r.error);
  return Promise.all(
    (r.data ?? []).map(async (p: { id: string; username: string; avatar_url: string | null }) => {
      let url = p.avatar_url;
      if (url && !/^https?:\/\//.test(url)) {
        url = db.storage.from("avatars").getPublicUrl(url).data.publicUrl;
      }
      return { id: p.id, label: p.username, ...(url ? { avatarUrl: url } : {}) };
    }),
  );
}
export function FollowButton(
  p: Base & {
    currentUserId: string | null;
    targetUserId: string;
    onChange?: (next: boolean) => void;
  },
) {
  const db = dbFor(p),
    Button = p.Button ?? NativeButton;
  const [following, setFollowing] = useState(false),
    [loading, setLoading] = useState(true);
  const a = useAction();
  useEffect(() => {
    let alive = true;
    setFollowing(false);
    setLoading(true);
    if (!db || !p.currentUserId) {
      setLoading(false);
      return;
    }
    db.from("user_follows")
      .select("follower_id")
      .eq("follower_id", p.currentUserId)
      .eq("following_id", p.targetUserId)
      .maybeSingle()
      .then((r: { data: unknown; error: unknown }) => {
        if (alive) {
          if (!r.error) setFollowing(Boolean(r.data));
          setLoading(false);
        }
      });
    return () => {
      alive = false;
    };
  }, [db, p.currentUserId, p.targetUserId]);
  if (!db || !p.currentUserId || p.currentUserId === p.targetUserId) return null;
  return (
    <Surface>
      <Button
        className={`wc6-action ${following ? "" : "wc6-primary"}`}
        disabled={a.busy || loading}
        aria-pressed={following}
        onClick={() =>
          void a.run(async () => {
            const r = following
              ? await db
                  .from("user_follows")
                  .delete()
                  .eq("follower_id", p.currentUserId)
                  .eq("following_id", p.targetUserId)
              : await db
                  .from("user_follows")
                  .insert({ follower_id: p.currentUserId, following_id: p.targetUserId });
            check(r.error);
            setFollowing(!following);
            p.onChange?.(!following);
            emit("follows");
          })
        }
      >
        {following ? "Following" : "Follow"}
      </Button>
      <ErrorLine text={a.error} />
    </Surface>
  );
}
export function FollowStats(p: Base & { profileUserId: string; people?: PersonOption[] }) {
  const db = dbFor(p),
    Button = p.Button ?? NativeButton;
  const [counts, setCounts] = useState({ followers: 0, following: 0 }),
    [open, setOpen] = useState<"followers" | "following" | null>(null),
    [list, setList] = useState<PersonOption[]>([]),
    [offset, setOffset] = useState(0);
  const a = useAction();
  useEffect(() => {
    let alive = true;
    const load = async () => {
      if (!db) return;
      const r = await db.rpc("wc6_follow_counts", { p_user: p.profileUserId });
      if (alive && !r.error && r.data?.[0]) setCounts(r.data[0]);
    };
    void load();
    window.addEventListener("wc6:follows", load);
    return () => {
      alive = false;
      window.removeEventListener("wc6:follows", load);
    };
  }, [db, p.profileUserId]);
  const loadList = (side: "followers" | "following", start = 0) =>
    void a.run(async () => {
      const r = await db
        .from("user_follows")
        .select(side === "followers" ? "follower_id" : "following_id")
        .eq(side === "followers" ? "following_id" : "follower_id", p.profileUserId)
        .order("created_at", { ascending: false })
        .range(start, start + 49);
      check(r.error);
      const people = await resolvePeople(
        db,
        (r.data ?? []).map(
          (x: Record<string, string>) => x[side === "followers" ? "follower_id" : "following_id"],
        ),
      );
      setList((prev) => (start ? [...prev, ...people] : people));
      setOffset(start);
      setOpen(side);
    });
  if (!db) return null;
  return (
    <Surface>
      <div className="wc6-row">
        <Button onClick={() => loadList("followers")}>
          <strong>{counts.followers}</strong> followers
        </Button>
        <Button onClick={() => loadList("following")}>
          <strong>{counts.following}</strong> following
        </Button>
      </div>
      {open && (
        <section aria-label={open}>
          <div className="wc6-row">
            <h3 className="wc6-grow">{open}</h3>
            <Button aria-label="Close follower list" onClick={() => setOpen(null)}>
              ×
            </Button>
          </div>
          <div className="wc6-list">
            {list.map((person) => (
              <a
                className="wc6-row"
                key={person.id}
                href={`/u/${encodeURIComponent(person.label.replace(/^@/, ""))}`}
              >
                <Avatar label={person.label} src={person.avatarUrl ?? null} />@
                {person.label.replace(/^@/, "")}
              </a>
            ))}
            {!list.length && <p>No one yet.</p>}
          </div>
          {list.length < counts[open] && (
            <Button
              className="wc6-action"
              disabled={a.busy}
              onClick={() => loadList(open, offset + 50)}
            >
              Load more
            </Button>
          )}
        </section>
      )}
      <ErrorLine text={a.error} />
    </Surface>
  );
}
export function OutfitRating(p: Base & { currentUserId: string | null; postId: string }) {
  const db = dbFor(p),
    Button = p.Button ?? NativeButton;
  const [score, setScore] = useState(8),
    [mine, setMine] = useState<number | null>(null),
    [stats, setStats] = useState({ average: 0, total: 0 }),
    [loaded, setLoaded] = useState(false);
  const a = useAction();
  const load = async () => {
    const r = await db.rpc("wc6_rating_summary", { p_post: String(p.postId) });
    check(r.error);
    const s = r.data?.[0];
    if (s) {
      setStats({ average: Number(s.average), total: Number(s.total) });
      setMine(s.mine);
      setScore(s.mine ?? 8);
    }
    setLoaded(true);
  };
  useEffect(() => {
    setLoaded(false);
    setMine(null);
    void a.run(load);
  }, [db, p.postId, p.currentUserId]);
  return (
    <Surface>
      <div className="wc6-row wc6-rating">
        <span>
          Rating <strong>{stats.total ? stats.average.toFixed(1) : "—"}/10</strong>{" "}
          <span className="wc6-muted">({stats.total})</span>
        </span>
        {p.currentUserId && (
          <>
            <input
              aria-label="Your rating"
              type="range"
              min={1}
              max={10}
              step={1}
              value={score}
              onChange={(e) => setScore(Number(e.target.value))}
            />
            <span>{score}/10</span>
            <Button
              className="wc6-action"
              disabled={a.busy || !loaded}
              onClick={() =>
                void a.run(async () => {
                  const r = await db.from("wc3_ratings").upsert(
                    {
                      post_id: String(p.postId),
                      user_id: p.currentUserId,
                      score,
                      updated_at: new Date().toISOString(),
                    },
                    { onConflict: "post_id,user_id" },
                  );
                  check(r.error);
                  await load();
                })
              }
            >
              {a.busy ? "Saving…" : mine === score ? "Saved" : "Rate"}
            </Button>
          </>
        )}
      </div>
      {mine !== null && <p className="wc6-muted">Your saved rating: {mine}/10</p>}
      <ErrorLine text={a.error} />
    </Surface>
  );
}
export function PinButton(p: Base & { currentUserId: string | null; postId: string }) {
  const db = dbFor(p),
    Button = p.Button ?? NativeButton;
  const [pinned, setPinned] = useState(false);
  const a = useAction();
  useEffect(() => {
    let alive = true;
    setPinned(false);
    if (p.currentUserId)
      db.from("profile_pins")
        .select("post_id")
        .eq("user_id", p.currentUserId)
        .eq("post_id", String(p.postId))
        .maybeSingle()
        .then((r: { data: unknown }) => {
          if (alive) setPinned(Boolean(r.data));
        });
    return () => {
      alive = false;
    };
  }, [db, p.currentUserId, p.postId]);
  if (!p.currentUserId) return null;
  return (
    <Surface>
      <Button
        className="wc6-action"
        aria-pressed={pinned}
        disabled={a.busy}
        onClick={() =>
          void a.run(async () => {
            const r = pinned
              ? await db
                  .from("profile_pins")
                  .delete()
                  .eq("user_id", p.currentUserId)
                  .eq("post_id", String(p.postId))
              : await db
                  .from("profile_pins")
                  .insert({ user_id: p.currentUserId, post_id: String(p.postId) });
            check(r.error);
            setPinned(!pinned);
            emit("pins");
          })
        }
      >
        {pinned ? "Pinned" : "Pin"}
      </Button>
      <ErrorLine text={a.error} />
    </Surface>
  );
}
export function LibraryAudio(p: Base & { bucket: string; path: string }) {
  const db = dbFor(p);
  const [url, setUrl] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await db.storage.from(p.bucket).createSignedUrl(p.path, p.bucket === "wc3-voice" ? 60 : 3600);
        check(r.error);
        if (alive) setUrl(r.data.signedUrl);
      } catch (e) {
        if (alive) { setUrl(""); setError(message(e)); }
      }
    };
    void load();
    const timer = setInterval(load, p.bucket === "wc3-voice" ? 45000 : 3300000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [db, p.bucket, p.path]);
  return (
    <Surface>
      {url && <audio controls preload="none" src={url} aria-label="Play audio" onTimeUpdate={(e) => { if (p.bucket === "wc3-music" && clipEnded(e.currentTarget)) e.currentTarget.pause(); }} />}
      <ErrorLine text={error} />
    </Surface>
  );
}
export function MusicSelection(
  p: Base & {
    currentUserId: string | null;
    postId?: string;
    onSelect?: (t: Track) => void | Promise<void>;
    maxUploadBytes?: number;
    schemaVersion?: string;
  },
) {
  const db = dbFor(p),
    Button = p.Button ?? NativeButton;
  const [tracks, setTracks] = useState<Track[]>([]),
    [saved, setSaved] = useState<string[]>([]),
    [tab, setTab] = useState<"library" | "saved">("library"),
    [page, setPage] = useState(0),
    [more, setMore] = useState(false),
    [query, setQuery] = useState(""),
    [title, setTitle] = useState(""),
    [artist, setArtist] = useState(""),
    [rights, setRights] = useState(false),
    [file, setFile] = useState<File | null>(null),
    [selected, setSelected] = useState<Track | null>(null),
    [notice, setNotice] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);
  const a = useAction();
  const load = async (start = 0) => {
    let q = db
      .from("wc3_tracks")
      .select("id,title,artist,storage_path")
      .order("created_at", { ascending: false })
      .range(start, start + 49);
    if (query.trim()) q = q.ilike("title", `%${query.trim().replace(/[%_]/g, "")}%`);
    if (tab === "saved") {
      const s = await db
        .from("wc6_music_saves")
        .select("track_id")
        .eq("user_id", p.currentUserId)
        .order("created_at", { ascending: false });
      check(s.error);
      const ids = (s.data ?? []).map((x: { track_id: string }) => x.track_id);
      setSaved(ids);
      if (!ids.length) {
        setTracks([]);
        setMore(false);
        return;
      }
      q = q.in("id", ids);
    }
    const r = await q;
    check(r.error);
    setTracks((prev) => (start ? [...prev, ...r.data] : (r.data ?? [])));
    setMore((r.data ?? []).length === 50);
    setPage(start);
  };
  useEffect(() => {
    void a.run(async () => {
      if (p.currentUserId) {
        const s = await db
          .from("wc6_music_saves")
          .select("track_id")
          .eq("user_id", p.currentUserId);
        check(s.error);
        setSaved((s.data ?? []).map((x: { track_id: string }) => x.track_id));
      } else setSaved([]);
      await load();
    });
  }, [db, p.currentUserId, tab, query]);
  const upload = () =>
    void a.run(async () => {
      if (!p.currentUserId || !file || !title.trim() || !rights)
        throw new Error("Add a title, audio and permission to share it.");
      if (file.size <= 0 || file.size > (p.maxUploadBytes ?? 50 * 1024 * 1024))
        throw new Error("Audio must be non-empty and at most 50 MB.");
      const mime = musicUploadMime(file);
      if (!mime) throw new Error("Choose MP3, M4A, WAV, Ogg or WebM audio. For other formats, export an M4A copy.");
      const path = `${p.currentUserId}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const up = await db.storage.from("wc3-music").upload(path, file, { contentType: mime });
      check(up.error);
      try {
        const r = await db.from("wc3_tracks").insert({
          uploader_id: p.currentUserId,
          rights_confirmed: true,
          title: title.trim(),
          artist: artist.trim(),
          storage_path: path,
        });
        check(r.error);
      } catch (e) {
        await db.storage.from("wc3-music").remove([path]);
        throw e;
      }
      setTitle("");
      setArtist("");
      setRights(false);
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
      setNotice("Published to the public library.");
      setTab("library");
      await load();
    });
  return (
    <Surface>
      <h2>Music library</h2>
      <div role="tablist" className="wc6-tabs">
        <Button role="tab" aria-selected={tab === "library"} onClick={() => setTab("library")}>
          Public library
        </Button>
        {p.currentUserId && (
          <Button role="tab" aria-selected={tab === "saved"} onClick={() => setTab("saved")}>
            Saved songs
          </Button>
        )}
      </div>
      <input
        aria-label="Search library"
        placeholder="Search songs"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {p.currentUserId && (
        <details>
          <summary>Publish a song</summary>
          <form
            className="wc6-upload"
            onSubmit={(e) => {
              e.preventDefault();
              upload();
            }}
          >
            <input
              aria-label="Track title"
              maxLength={120}
              value={title}
              placeholder="Song title"
              onChange={(e) => setTitle(e.target.value)}
            />
            <input
              aria-label="Artist"
              maxLength={120}
              value={artist}
              placeholder="Artist"
              onChange={(e) => setArtist(e.target.value)}
            />
            <input
              ref={fileRef}
              aria-label="Audio file"
              type="file"
              accept={MUSIC_ACCEPT}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            <label className="wc6-row">
              <input
                type="checkbox"
                checked={rights}
                onChange={(e) => setRights(e.target.checked)}
              />
              I have permission to share this audio
            </label>
            <Button
              className="wc6-action wc6-primary"
              type="submit"
              disabled={a.busy || !rights || !file || !title.trim()}
            >
              Publish song
            </Button>
          </form>
        </details>
      )}
      {tracks.map((t) => (
        <article key={t.id} className="wc6-track">
          <div className="wc6-row">
            <div className="wc6-grow">
              <strong>{t.title}</strong>
              <div className="wc6-muted">{t.artist}</div>
            </div>
            {p.currentUserId && (
              <Button
                aria-label={`${saved.includes(t.id) ? "Unsave" : "Save"} ${t.title}`}
                aria-pressed={saved.includes(t.id)}
                className="wc6-action"
                disabled={a.busy}
                onClick={() =>
                  void a.run(async () => {
                    const isSaved = saved.includes(t.id);
                    const r = isSaved
                      ? await db
                          .from("wc6_music_saves")
                          .delete()
                          .eq("user_id", p.currentUserId)
                          .eq("track_id", t.id)
                      : await db
                          .from("wc6_music_saves")
                          .insert({ user_id: p.currentUserId, track_id: t.id });
                    check(r.error);
                    setSaved((prev) =>
                      isSaved ? prev.filter((id) => id !== t.id) : [...prev, t.id],
                    );
                    if (tab === "saved") setTracks((prev) => prev.filter((x) => x.id !== t.id));
                  })
                }
              >
                {saved.includes(t.id) ? "Saved" : "Save"}
              </Button>
            )}
            {(p.postId || p.onSelect) && (
              <Button className="wc6-action" onClick={() => setSelected(t)}>
                Use
              </Button>
            )}
          </div>
          <LibraryAudio client={db} bucket="wc3-music" path={t.storage_path} />
        </article>
      ))}
      {!tracks.length && !a.busy && <p>No songs yet.</p>}
      {more && (
        <Button
          className="wc6-action"
          disabled={a.busy}
          onClick={() => void a.run(() => load(page + 50))}
        >
          Load more
        </Button>
      )}
      {selected && (
        <div className="wc6-row">
          <span className="wc6-grow">{selected.title}</span>
          <Button
            className="wc6-action"
            disabled={a.busy}
            onClick={() =>
              void a.run(async () => {
                if (p.postId) {
                  const r = await db
                    .from("wc3_post_music")
                    .upsert(
                      { post_id: String(p.postId), track_id: selected.id },
                      { onConflict: "post_id" },
                    );
                  check(r.error);
                }
                await p.onSelect?.(selected);
                setSelected(null);
                setNotice("Song attached.");
              })
            }
          >
            Confirm music
          </Button>
          <Button onClick={() => setSelected(null)}>Cancel</Button>
        </div>
      )}
      <p role="status">{notice}</p>
      <ErrorLine text={a.error} />
    </Surface>
  );
}
type Comment = {
  id: string;
  user_id: string;
  body: string;
  created_at: string;
  parent_id: string | null;
  likes: number;
  liked: boolean;
};
export function CommentsSection(
  p: Base & { currentUserId: string | null; postId: string; people?: PersonOption[]; /** Opens straight away with no button of its own. */ onClose?: () => void },
) {
  const db = dbFor(p),
    Button = p.Button ?? NativeButton;
  const [open, setOpen] = useState(!!p.onClose),
    [rows, setRows] = useState<Comment[]>([]),
    [people, setPeople] = useState<PersonOption[]>([]),
    [draft, setDraft] = useState(""),
    [reply, setReply] = useState<Comment | null>(null),
    [more, setMore] = useState(false),
    [page, setPage] = useState(0);
  const a = useAction(),
    input = useRef<HTMLInputElement | null>(null);
  const load = async (start = 0) => {
    const r = await db.rpc("wc6_comments", { p_post: String(p.postId), p_offset: start });
    check(r.error);
    const list: Comment[] = r.data ?? [];
    const profiles = await resolvePeople(db, [...new Set(list.map((c) => c.user_id))]);
    setPeople((prev) => [...prev.filter((x) => !profiles.some((y) => y.id === x.id)), ...profiles]);
    setRows((prev) => (start ? [...prev, ...list] : list));
    setPage(start);
    setMore(list.length === 50);
  };
  useEffect(() => {
    if (!open) return;
    void a.run(() => load());
    const ch = db
      .channel?.(`wc6-comments-${p.postId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "post_comments", filter: `post_id=eq.${p.postId}` },
        () => void a.run(() => load()),
      )
      .subscribe();
    return () => {
      if (ch) void db.removeChannel(ch);
    };
  }, [db, p.postId, p.currentUserId, open]);
  const identity = (id: string) =>
    people.find((x) => x.id === id) ??
    p.people?.find((x) => x.id === id) ?? { id, label: "member" };
  return (
    <Surface>
      {!p.onClose && <Button className="wc6-action" aria-expanded={open} onClick={() => setOpen(!open)}>
        Comments
      </Button>}
      {open && (
        <section aria-label="Post comments">
          <div className="wc6-row">
            <h3 className="wc6-grow">Comments</h3>
            <Button
              aria-label="Refresh comments"
              disabled={a.busy}
              onClick={() => void a.run(() => load())}
            >
              ↻
            </Button>
            <Button aria-label="Close comments" onClick={() => (p.onClose ? p.onClose() : setOpen(false))}>
              ×
            </Button>
          </div>
          <div className="wc6-list">
            {rows.map((c) => {
              const person = identity(c.user_id);
              const parent = rows.find((x) => x.id === c.parent_id);
              return (
                <div key={c.id} className="wc6-comment">
                  <a href={`/u/${encodeURIComponent(person.label.replace(/^@/, ""))}`}>
                    <Avatar label={person.label} src={person.avatarUrl ?? null} />
                  </a>
                  <div>
                    <StaffIdentity
                      supabase={db}
                      userId={c.user_id}
                      label={`@${person.label.replace(/^@/, "")}`}
                      href={`/u/${encodeURIComponent(person.label.replace(/^@/, ""))}`}
                    />
                    {c.parent_id && (
                      <p className="wc6-muted">
                        Reply to @{parent ? identity(parent.user_id).label : "member"}
                      </p>
                    )}
                    <p>{c.body}</p>
                    <div className="wc6-comment-foot">
                      <time dateTime={c.created_at}>
                        {new Date(c.created_at).toLocaleDateString()}
                      </time>
                      {p.currentUserId && (
                        <Button
                          onClick={() => {
                            setReply(c);
                            input.current?.focus();
                          }}
                        >
                          Reply
                        </Button>
                      )}
                      {c.likes > 0 && <span>{c.likes} likes</span>}
                      {c.user_id === p.currentUserId && (
                        <Button
                          aria-label="Delete comment"
                          disabled={a.busy}
                          onClick={() =>
                            void a.run(async () => {
                              const r = await db
                                .from("post_comments")
                                .delete()
                                .eq("id", c.id)
                                .eq("user_id", p.currentUserId);
                              check(r.error);
                              await load();
                            })
                          }
                        >
                          Delete
                        </Button>
                      )}
                    </div>
                  </div>
                  {p.currentUserId && (
                    <Button
                      aria-label={`${c.liked ? "Unlike" : "Like"} comment`}
                      aria-pressed={c.liked}
                      disabled={a.busy}
                      onClick={() =>
                        void a.run(async () => {
                          const r = c.liked
                            ? await db
                                .from("wc6_comment_likes")
                                .delete()
                                .eq("comment_id", c.id)
                                .eq("user_id", p.currentUserId)
                            : await db
                                .from("wc6_comment_likes")
                                .insert({ comment_id: c.id, user_id: p.currentUserId });
                          check(r.error);
                          await load();
                        })
                      }
                    >
                      {c.liked ? "♥" : "♡"}
                    </Button>
                  )}
                </div>
              );
            })}
            {!rows.length && !a.busy && <p>No comments yet.</p>}
          </div>
          {more && (
            <Button
              className="wc6-action"
              onClick={() => void a.run(() => load(page + 50))}
              disabled={a.busy}
            >
              Load more
            </Button>
          )}
          {reply && (
            <div className="wc6-row wc6-muted">
              <span className="wc6-grow">Replying to @{identity(reply.user_id).label}</span>
              <Button aria-label="Cancel reply" onClick={() => setReply(null)}>
                ×
              </Button>
            </div>
          )}
          {p.currentUserId ? (
            <form
              className="wc6-composer"
              onSubmit={(e) => {
                e.preventDefault();
                void a.run(async () => {
                  const text = draft.trim();
                  if (!text || text.length > 280)
                    throw new Error("Write a comment of 1–280 characters.");
                  const r = await db.from("post_comments").insert({
                    post_id: String(p.postId),
                    user_id: p.currentUserId,
                    body: text,
                    parent_id: reply?.id ?? null,
                  });
                  check(r.error);
                  setDraft("");
                  setReply(null);
                  await load();
                });
              }}
            >
              <Avatar
                label={identity(p.currentUserId).label}
                src={identity(p.currentUserId).avatarUrl ?? null}
              />
              <input
                ref={input}
                aria-label="Comment"
                placeholder="Add a comment…"
                value={draft}
                maxLength={280}
                onChange={(e) => setDraft(e.target.value)}
              />
              <Button
                aria-label="Post comment"
                className="wc6-icon"
                type="submit"
                disabled={a.busy || !draft.trim()}
              >
                ↑
              </Button>
            </form>
          ) : (
            <p>Sign in to comment.</p>
          )}
          <ErrorLine text={a.error} />
        </section>
      )}
    </Surface>
  );
}
type Room = {
  id: string;
  kind: string;
  title: string;
  preview: string;
  last_at: string;
  unread: number;
  folder: "primary" | "general";
  pinned: boolean;
  member_ids: string[];
};
export const REACTION_EMOJI = ["❤️", "😂", "👍", "🔥", "😮", "😢"] as const;
type ReactionRow = { message_id: string; user_id: string; emoji: string };
type ReplyRow = { message_id: string; reply_to: string | null };
type ChatMessage = {
  id: string;
  sender_id: string | null;
  body: string;
  voice_path: string | null;
  attachment_path?: string | null;
  attachment_kind?: string | null;
  created_at: string;
};
const dayOf = (at?: string) => (at ? new Date(at).toDateString() : "");
const dayName = (at: string) => {
  const now = new Date(), day = new Date(at), before = new Date(now);
  before.setDate(now.getDate() - 1);
  return day.toDateString() === now.toDateString() ? "Today" : day.toDateString() === before.toDateString() ? "Yesterday" : day.toLocaleDateString([], { month: "short", day: "numeric", ...(day.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
};
/** One to three emoji and nothing else. They're drawn big, without a bubble. */
export const onlyEmoji = (body: string) => { const t = body.replace(/\s/g, ""); return /^(?:\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]{2})/u.test(t) && /^(?:[\u{1F1E6}-\u{1F1FF}]{2}|\p{Extended_Pictographic}[\uFE0F\u{1F3FB}-\u{1F3FF}]*(?:\u200D\p{Extended_Pictographic}[\uFE0F\u{1F3FB}-\u{1F3FF}]*)*){1,3}$/u.test(t); };
const REPORT_REASONS = ["Bullying or threats", "Nudity or sexual", "Someone looks under 18", "Spam or scam", "Something else"];
export function MessagesPanel(
  p: Base & {
    currentUserId: string;
    people?: PersonOption[];
    initialRecipientId?: string;
    initialChatId?: string;
    initialInvites?: boolean;
    embedded?: boolean;
    onClose?: () => void;
    /** Optional per-conversation layer drawn behind the thread (e.g. the viewer's private background). */
    threadBackground?: (chatId: string) => React.ReactNode;
    /** Optional button at the end of the conversation header that opens its settings. `extra` is the pin and move buttons, to show in there. */
    threadTools?: (chatId: string, kind: string, extra: React.ReactNode) => React.ReactNode;
    /** Optional buttons at the end of a direct message's header (e.g. calling the other person). */
    directActions?: (chatId: string, other: { id: string; label: string; avatarUrl: string | null }) => React.ReactNode;
    /** Sends a report about somebody else's message to the moderators. Without it, there's no report button. */
    onReport?: (senderId: string, words: string, reason: string) => Promise<void>;
    /** Group picture URLs by chat id, supplied by the host (private, signed, already moderated). */
    groupAvatars?: Record<string, string>;
    /** Called with the ids of the viewer's group chats whenever the inbox loads. */
    onGroupIds?: (ids: string[]) => void;
    /** Called with the open conversation's id, or "" when the inbox list is showing. */
    onActiveChange?: (id: string) => void;
  },
) {
  const db = dbFor(p),
    Button = p.Button ?? NativeButton;
  const [reportOf, setReportOf] = useState("");
  const [rooms, setRooms] = useState<Room[]>([]),
    [active, setActive] = useState(p.initialChatId ?? ""),
    [messages, setMessages] = useState<ChatMessage[]>([]),
    [people, setPeople] = useState<PersonOption[]>(p.people ?? []),
    [draft, setDraft] = useState(""),
    [tab, setTab] = useState<"primary" | "general" | "invites">(
      p.initialInvites ? "invites" : "primary",
    ),
    [creating, setCreating] = useState<"direct" | "group" | null>(null),
    [selected, setSelected] = useState<string[]>([]),
    [results, setResults] = useState<PersonOption[]>([]),
    [invites, setInvites] = useState<
      { id: string; title: string; inviter_id: string; chat_id: string }[]
    >([]),
    [title, setTitle] = useState(""),
    [search, setSearch] = useState(""),
    [pickerOpen, setPickerOpen] = useState(true),
    [older, setOlder] = useState(false),
    [emoji, setEmoji] = useState(false),
    [recording, setRecording] = useState(false),
    [voice, setVoice] = useState<{ blob: Blob; seconds: number } | null>(null);
  const [reactions, setReactions] = useState<ReactionRow[]>([]),
    [replies, setReplies] = useState<Record<string, string | null>>({}),
    [replyTo, setReplyTo] = useState<ChatMessage | null>(null),
    [reacting, setReacting] = useState(""),
    [pinned, setPinned] = useState<ChatMessage[]>([]),
    [canPin, setCanPin] = useState(false);
  const [attachment, setAttachment] = useState<File | null>(null);
  const attachmentRef = useRef<HTMLInputElement | null>(null);
  const a = useAction(),
    rec = useRef<MediaRecorder | null>(null),
    stream = useRef<MediaStream | null>(null),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    bottom = useRef<HTMLDivElement | null>(null),
    activeRef = useRef("");
  activeRef.current = active;
  const person = (id: string | null) =>
    people.find((x) => x.id === id) ?? { id: id ?? "", label: "member" };
  const room = rooms.find((x) => x.id === active);
  // Tap a message for its time and buttons. Two quick taps put a heart on it.
  const [acts, setActs] = useState(""), [hearted, setHearted] = useState(""), lastTap = useRef({ id: "", at: 0 });
  const tapped = (m: ChatMessage, e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("button, a, audio, video, input, .wc65-picker")) return;
    if (lastTap.current.id === m.id && e.timeStamp - lastTap.current.at < 320) {
      lastTap.current = { id: "", at: 0 };
      setHearted(""); requestAnimationFrame(() => setHearted(m.id));
      if (!reactions.some((x) => x.message_id === m.id && x.user_id === p.currentUserId && x.emoji === "❤️")) void react(m, "❤️");
      return;
    }
    lastTap.current = { id: m.id, at: e.timeStamp };
    setActs((id) => (id === m.id ? "" : m.id));
  };
  const react = (m: ChatMessage, emoji: string) =>
    a.run(async () => {
      const on = !reactions.some((x) => x.message_id === m.id && x.user_id === p.currentUserId && x.emoji === emoji);
      const r = await db.rpc("wc65_react", { p_message: m.id, p_emoji: emoji, p_on: on });
      check(r.error);
      setReacting("");
      setReactions((prev) =>
        on
          ? [...prev, { message_id: m.id, user_id: p.currentUserId, emoji }]
          : prev.filter((x) => !(x.message_id === m.id && x.user_id === p.currentUserId && x.emoji === emoji)),
      );
    });
  const pin = (m: ChatMessage, on: boolean) =>
    a.run(async () => {
      const r = await db.rpc("wc65_pin_message", { p_message: m.id, p_on: on });
      check(r.error);
      setPinned((prev) => (on ? [m, ...prev.filter((x) => x.id !== m.id)].slice(0, 3) : prev.filter((x) => x.id !== m.id)));
    });
  const loadRooms = async () => {
    const r = await db.rpc("wc6_inbox");
    check(r.error);
    const list: Room[] = r.data ?? [];
    setRooms(list);
    p.onGroupIds?.(list.filter((c) => c.kind === "group").map((c) => c.id));
    const invitations = await db.rpc("wc61_invites");
    check(invitations.error);
    setInvites(invitations.data ?? []);
    const ids = [
      ...new Set([
        ...list.flatMap((c) => c.member_ids),
        ...(invitations.data ?? []).map((x: { inviter_id: string }) => x.inviter_id),
      ]),
    ];
    const resolved = await resolvePeople(db, ids);
    setPeople((prev) => [...prev.filter((x) => !resolved.some((y) => y.id === x.id)), ...resolved]);
  };
  const loadMessages = async (id: string, before?: string) => {
    let q = db
      .from("wc3_messages")
      .select("id,sender_id,body,voice_path,attachment_path,attachment_kind,created_at")
      .eq("chat_id", id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(50);
    if (before) q = q.lt("created_at", before);
    const r = await q;
    check(r.error);
    if (activeRef.current !== id) return;
    const list: ChatMessage[] = [...(r.data ?? [])].reverse();
    setMessages((prev) => (before ? [...list, ...prev] : list));
    setOlder(list.length === 50);
    if (!before) {
      // Pins are decoration too: any failure just means no banner.
      void (async () => {
        try {
          const [pin, can] = await Promise.all([
            db.from("wc65_pinned_messages").select("message_id").eq("chat_id", id).order("created_at", { ascending: false }).limit(3),
            db.rpc("wc65_can_pin", { p_chat: id }),
          ]);
          const ids = pin.error ? [] : ((pin.data ?? []) as { message_id: string }[]).map((x) => x.message_id);
          let found: ChatMessage[] = [];
          if (ids.length) {
            const rows = await db.from("wc3_messages").select("id,sender_id,body,voice_path,attachment_path,attachment_kind,created_at").in("id", ids);
            found = rows.error ? [] : ids.flatMap((mid) => ((rows.data ?? []) as ChatMessage[]).filter((m) => m.id === mid));
          }
          if (activeRef.current === id) {
            setPinned(found);
            setCanPin(!can.error && can.data === true);
          }
        } catch {
          if (activeRef.current === id) setPinned([]);
        }
      })();
      // Reactions and replies are decoration: a failure here must never hide the messages themselves.
      const ids = list.map((m) => m.id);
      if (ids.length) {
        const [rx, rp] = await Promise.all([
          db.from("wc65_message_reactions").select("message_id,user_id,emoji").in("message_id", ids),
          db.from("wc65_message_replies").select("message_id,reply_to").in("message_id", ids),
        ]);
        if (activeRef.current === id) {
          setReactions(rx.error ? [] : ((rx.data ?? []) as ReactionRow[]));
          setReplies(
            rp.error
              ? {}
              : Object.fromEntries(((rp.data ?? []) as ReplyRow[]).map((x) => [x.message_id, x.reply_to])),
          );
        }
      } else {
        setReactions([]);
        setReplies({});
      }
    }
    const mark = await db.rpc("wc3_mark_read", { p_chat: id });
    check(mark.error);
    await loadRooms();
  };
  const onActiveChange = p.onActiveChange;
  useEffect(() => {
    onActiveChange?.(active);
  }, [active, onActiveChange]);
  useEffect(() => {
    void a.run(async () => {
      await loadRooms();
      if (activeRef.current) await loadMessages(activeRef.current);
    });
    if (p.initialRecipientId) {
      setCreating("direct");
      setSelected([p.initialRecipientId]);
      void resolvePeople(db, [p.initialRecipientId]).then(resolved => setPeople(prev => [...prev.filter(x => x.id !== p.initialRecipientId), ...resolved]));
    }
    const refresh = () =>
      void a.run(async () => {
        await loadRooms();
        if (activeRef.current) await loadMessages(activeRef.current);
      });
    const poll = setInterval(() => { if (!document.hidden) refresh(); }, 15000);
    window.addEventListener("focus", refresh);
    const ch = db
      .channel?.(`wc6-inbox-${p.currentUserId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "wc3_messages" },
        () =>
          void a.run(async () => {
            await loadRooms();
            if (activeRef.current) await loadMessages(activeRef.current);
          }),
      )
      .subscribe();
    return () => {
      clearInterval(poll);
      window.removeEventListener("focus", refresh);
      if (ch) void db.removeChannel(ch);
      if (rec.current?.state === "recording") rec.current.stop();
      stream.current?.getTracks().forEach((t) => t.stop());
      if (timer.current) clearTimeout(timer.current);
    };
  }, [db, p.currentUserId]);
  useEffect(() => {
    setMessages([]);
    setReactions([]);
    setReplies({});
    setReplyTo(null);
    setReacting("");
    setPinned([]);
    setCanPin(false);
    setAttachment(null);
    setDraft("");
    setVoice(null);
    if (attachmentRef.current) attachmentRef.current.value = "";
    if (active) void a.run(() => loadMessages(active));
  }, [active]);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") p.onClose?.();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [p.onClose]);
  const record = async () => {
    if (recording) {
      rec.current?.stop();
      setRecording(false);
      return;
    }
    await a.run(async () => {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = s;
      const r = new MediaRecorder(s);
      rec.current = r;
      const chunks: BlobPart[] = [];
      const start = Date.now();
      r.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      r.onstop = () => {
        s.getTracks().forEach((t) => t.stop());
        setRecording(false);
        setVoice({
          blob: new Blob(chunks, { type: r.mimeType }),
          seconds: Math.min(60, Math.max(1, Math.round((Date.now() - start) / 1000))),
        });
      };
      r.start();
      setRecording(true);
      timer.current = setTimeout(() => {
        if (r.state === "recording") r.stop();
      }, 60000);
    });
  };
  useEffect(() => {
    let alive = true;
    if (!creating) {
      setResults([]);
      return;
    }
    const delay = setTimeout(
      () => {
        void db
          .rpc("wc61_search_people", { p_query: search.trim(), p_group: creating === "group" })
          .then(
            async (r: {
              data: { id: string; username: string; avatar_url: string | null }[];
              error: unknown;
            }) => {
              check(r.error);
              const resolved = await resolvePeople(
                db,
                (r.data ?? []).map((x) => x.id),
              );
              if (!alive) return;
              setResults(resolved);
              setPeople((prev) => [
                ...prev.filter((x) => !resolved.some((y) => y.id === x.id)),
                ...resolved,
              ]);
            },
          )
          .catch((e: unknown) => {
            if (alive)
              void a.run(async () => {
                throw e;
              });
          });
      },
      search.trim() ? 180 : 0,
    );
    return () => {
      alive = false;
      clearTimeout(delay);
    };
  }, [db, creating, search]);
  const candidates = results;
  const visible = rooms.filter(
    (x) =>
      x.folder === tab &&
      (x.title || x.member_ids.map((id) => person(id).label).join(" "))
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const writing = Boolean(draft.trim() || voice || attachment);
  /** Pin this chat, or move it to the other tab. */
  const sorting = room && (
    <>
      <Button
        className={p.threadTools ? "wc88-row" : "wc6-icon"}
        aria-label={room.pinned ? "Unpin conversation" : "Pin conversation"}
        onClick={() =>
          void a.run(async () => {
            const r = await db.from("wc6_chat_preferences").upsert(
              {
                chat_id: room.id,
                user_id: p.currentUserId,
                folder: room.folder,
                pinned: !room.pinned,
              },
              { onConflict: "user_id,chat_id" },
            );
            check(r.error);
            await loadRooms();
          })
        }
      >
        <Pin aria-hidden size={18} fill={room.pinned ? "currentColor" : "none"} />{p.threadTools && <span>{room.pinned ? "Unpin chat" : "Pin chat"}</span>}
      </Button>
      <Button
        title={`Move to ${room.folder === "primary" ? "General" : "Primary"}`}
        aria-label="Move conversation"
        className={p.threadTools ? "wc88-row" : "wc6-icon"}
        onClick={() =>
          void a.run(async () => {
            const r = await db.from("wc6_chat_preferences").upsert(
              {
                chat_id: room.id,
                user_id: p.currentUserId,
                folder: room.folder === "primary" ? "general" : "primary",
                pinned: room.pinned,
              },
              { onConflict: "user_id,chat_id" },
            );
            check(r.error);
            await loadRooms();
          })
        }
      >
        <ArrowLeftRight aria-hidden size={18} />{p.threadTools && <span>Move to {room.folder === "primary" ? "General" : "Primary"}</span>}
      </Button>
    </>
  );
  return (
    <div
      role={p.embedded ? "region" : "dialog"}
      aria-modal={p.embedded ? undefined : true}
      aria-label="Messages"
      className={`wc6 wc6-chat ${p.embedded ? "wc61-embedded" : ""}`}
      data-thread={Boolean(active || creating)}
    >
      <style>{CSS}</style>
      <aside className="wc6-inbox" hidden={Boolean(active || creating)}>
        <div className="wc6-row">
          <h2 className="wc6-grow">{p.embedded ? "Chats" : "MESSAGES"}</h2>
          <Button
            aria-label="New group"
            title="New group"
            className="wc6-icon"
            onClick={() => {
              setSearch("");
              setCreating("group");
              setActive("");
              setSelected([]);
            }}
          >
            <Users aria-hidden size={19} />
          </Button>
          <Button
            aria-label="New message"
            className="wc6-icon"
            onClick={() => {
              setSearch("");
              setCreating("direct");
              setSelected([]);
              setActive("");
            }}
          >
            <SquarePen aria-hidden size={19} />
          </Button>
          {p.onClose && (
            <Button aria-label="Close messages" className="wc6-icon" onClick={p.onClose}>
              ×
            </Button>
          )}
        </div>
        <input
          aria-label="Search messages"
          placeholder="Search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div role="tablist" className="wc6-tabs">
          <Button role="tab" aria-selected={tab === "primary"} onClick={() => setTab("primary")}>
            Primary
          </Button>
          <Button role="tab" aria-selected={tab === "general"} onClick={() => setTab("general")}>
            General
          </Button>
          <Button
            role="tab"
            aria-selected={tab === "invites"}
            onClick={() => {
              setActive("");
              setCreating(null);
              setTab("invites");
            }}
          >
            Invites {invites.length || ""}
          </Button>
        </div>
        {tab === "invites" &&
          invites.map((invite) => (
            <div className="wc6-track" key={invite.id}>
              <strong>{invite.title}</strong>
              <p className="wc6-muted">@{person(invite.inviter_id).label} invited you</p>
              <div className="wc6-row">
                {[true, false].map((accept) => (
                  <Button
                    key={String(accept)}
                    className="wc6-action"
                    disabled={a.busy}
                    onClick={() =>
                      void a.run(async () => {
                        const r = await db.rpc("wc61_respond_invite", {
                          p_invite: invite.id,
                          p_accept: accept,
                        });
                        check(r.error);
                        await loadRooms();
                        if (accept) {
                          setTab("primary");
                          setActive(invite.chat_id);
                        }
                      })
                    }
                  >
                    {accept ? "Accept" : "Decline"}
                  </Button>
                ))}
              </div>
            </div>
          ))}
        {visible.map((c) => {
          const other = person(c.member_ids.find((id) => id !== p.currentUserId) ?? null);
          const groupSrc = c.kind === "group" ? p.groupAvatars?.[c.id] : undefined;
          const name = c.kind === "direct" ? other.label : c.title;
          return (
            <Button
              className="wc6-inbox-item"
              data-unread={c.unread > 0}
              aria-current={active === c.id ? true : undefined}
              key={c.id}
              onClick={() => {
                setCreating(null);
                setActive(c.id);
              }}
            >
              <Avatar
                label={name}
                {...(c.kind === "direct" && other.avatarUrl
                  ? { src: other.avatarUrl }
                  : groupSrc
                    ? { src: groupSrc }
                    : {})}
              />
              <span className="wc6-grow">
                <strong>
                  {name}
                  {c.pinned && <Pin aria-label="Pinned" size={12} className="wc84-pinned" />}
                </strong>
                <span className="wc6-preview">
                  {c.preview || "Start the conversation"}
                </span>
              </span>
              <span className="wc84-side">
                {c.last_at && <time dateTime={c.last_at}>{ago(c.last_at)}</time>}
                {c.unread > 0 && <span aria-label={`${c.unread} unread`} className="wc84-count">{c.unread > 99 ? "99+" : c.unread}</span>}
              </span>
            </Button>
          );
        })}
        {!visible.length && <p className="wc6-muted">No conversations here.</p>}
        <ErrorLine text={a.error} />
      </aside>
      <main className="wc6-thread" hidden={!active && !creating}>
        {creating ? (
          <div className="wc6-new">
            <div className="wc6-row">
              <Button
                className="wc6-icon"
                aria-label="Back to inbox"
                onClick={() => setCreating(null)}
              >
                <ArrowLeft aria-hidden size={20} />
              </Button>
              <h2>{creating === "group" ? "New group" : "New message"}</h2>
            </div>
            <div style={{ position: "relative" }}>
              <div className="wc6-row">
                <input
                  aria-label="Search people"
                  className="wc6-grow"
                  value={search}
                  placeholder={
                    creating === "group"
                      ? "Type a name or pick mutual friends…"
                      : "Type a name or pick someone…"
                  }
                  onFocus={() => setPickerOpen(true)}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPickerOpen(true);
                  }}
                />
                <Button
                  type="button"
                  className="wc6-icon"
                  aria-label={pickerOpen ? "Hide people list" : "Show people list"}
                  aria-expanded={pickerOpen}
                  onClick={() => setPickerOpen((v) => !v)}
                >
                  {pickerOpen ? "▲" : "▼"}
                </Button>
              </div>
              {pickerOpen && (
                <div
                  role="listbox"
                  aria-label="People to add"
                  className="wc6-list"
                  style={{
                    marginTop: 6,
                    maxHeight: 220,
                    overflowY: "auto",
                    border: "1px solid var(--border)",
                    borderRadius: 6,
                    padding: 6,
                  }}
                >
                  {candidates.length === 0 ? (
                    <p style={{ margin: "6px 8px", fontSize: 13, opacity: 0.7 }}>
                      {search.trim()
                        ? `No users matching "${search.trim()}".`
                        : creating === "group"
                          ? "No mutual friends available yet."
                          : "No people available to message yet."}
                    </p>
                  ) : (
                    candidates.map((x) => {
                      const isPicked = selected.includes(x.id);
                      return (
                        <label key={x.id} className="wc6-row" style={{ padding: "6px 8px", cursor: "pointer" }}>
                          <Avatar label={x.label} src={x.avatarUrl ?? null} />
                          <span className="wc6-grow">@{x.label.replace(/^@/, "")}</span>
                          <input
                            type="checkbox"
                            checked={isPicked}
                            onChange={() =>
                              setSelected((prev) =>
                                creating === "direct"
                                  ? prev.includes(x.id)
                                    ? []
                                    : [x.id]
                                  : prev.includes(x.id)
                                    ? prev.filter((id) => id !== x.id)
                                    : [...prev, x.id],
                              )
                            }
                          />
                        </label>
                      );
                    })
                  )}
                </div>
              )}
            </div>
            {creating === "group" && (
              <input
                aria-label="Group name"
                maxLength={80}
                placeholder="Group name"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            )}
            {selected.length > 0 && (
              <p>Selected: {selected.map((id) => `@${person(id).label}`).join(", ")}</p>
            )}
            <Button
              className="wc6-action wc6-primary"
              disabled={a.busy || (creating === "group" ? selected.length < 2 || selected.length > 19 || !title.trim() : selected.length !== 1)}
              onClick={() =>
                void a.run(async () => {
                  if (creating === "direct" && selected.length !== 1)
                    throw new Error("Select one person.");
                  if (creating === "group" && (selected.length < 2 || !title.trim()))
                    throw new Error("Name the group and select at least two mutual friends.");
                  const r = await db.rpc(
                    creating === "group" ? "wc61_create_group" : "wc3_create_chat",
                    {
                      p_users: selected,
                      p_title: creating === "group" ? title.trim() : "",
                    },
                  );
                  check(r.error);
                  await loadRooms();
                  setCreating(null);
                  setActive(r.data);
                  setSelected([]);
                  setTitle("");
                  setSearch("");
                })
              }
            >
              {creating === "group" ? "Send group invitations" : "Start chat"}
            </Button>
            <ErrorLine text={a.error} />
          </div>
        ) : !room ? (
          <p className="wc6-thread-empty">Your messages</p>
        ) : (
          <>
            <React.Fragment key={`bg-${room.id}`}>{p.threadBackground?.(room.id)}</React.Fragment>
            <header className="wc6-chat-head">
              <Button
                className="wc6-icon wc6-back"
                aria-label="Back to inbox"
                onClick={() => setActive("")}
              >
                <ArrowLeft aria-hidden size={20} />
              </Button>
              <Avatar
                label={room.title || "Chat"}
                src={
                  room.kind === "direct"
                    ? (person(room.member_ids.find((id) => id !== p.currentUserId) ?? null)
                        .avatarUrl ?? null)
                    : (p.groupAvatars?.[room.id] ?? null)
                }
              />
              <div className="wc6-grow">
                <h2>
                  {room.kind === "direct"
                    ? person(room.member_ids.find((id) => id !== p.currentUserId) ?? null).label
                    : room.title}
                </h2>
                <span className="wc6-muted">
                  {room.kind === "group" ? `${room.member_ids.length} members` : "Direct message"}
                </span>
              </div>
              {room.kind === "direct" && (() => {
                const id = room.member_ids.find((x) => x !== p.currentUserId), who = person(id ?? null);
                return id ? p.directActions?.(room.id, { id, label: who.label, avatarUrl: who.avatarUrl ?? null }) : null;
              })()}
              {p.threadTools ? <React.Fragment key={`tools-${room.id}`}>{p.threadTools(room.id, room.kind, sorting)}</React.Fragment> : sorting}
              {p.onClose && (
                <Button className="wc6-icon" aria-label="Close messages" onClick={p.onClose}>
                  ×
                </Button>
              )}
            </header>
            {pinned.length > 0 && (
              <section className="wc65-pins" aria-label="Pinned messages">
                {pinned.map((m) => (
                  <div key={m.id} className="wc65-pin">
                    <Pin aria-hidden size={13} />
                    <span className="wc65-pin-text">
                      <strong>@{person(m.sender_id).label}</strong> {m.body || (m.voice_path ? "Voice note" : "Photo or video")}
                    </span>
                    {canPin && (
                      <button type="button" className="wc65-act" aria-label="Unpin message" disabled={a.busy} onClick={() => void pin(m, false)}>
                        ✕
                      </button>
                    )}
                  </div>
                ))}
              </section>
            )}
            <div
              className="wc6-messages"
              onLoadCapture={(e) => {
                // A photo at the end finishes loading after the chat has scrolled down. Keep it in view.
                const box = e.currentTarget;
                if ((e.target as HTMLElement).closest(".wc64-media") && box.scrollHeight - box.scrollTop - box.clientHeight < 420) box.scrollTop = box.scrollHeight;
              }}
            >
              {older && (
                <Button
                  className="wc6-action"
                  disabled={a.busy}
                  onClick={() => {
                    const first = messages[0];
                    if (first) void a.run(() => loadMessages(active, first.created_at));
                  }}
                >
                  Older messages
                </Button>
              )}
              {messages.map((m, i) => {
                const mine = m.sender_id === p.currentUserId, before = messages[i - 1], next = messages[i + 1];
                const first = before?.sender_id !== m.sender_id || dayOf(before?.created_at) !== dayOf(m.created_at);
                const end = next?.sender_id !== m.sender_id || dayOf(next?.created_at) !== dayOf(m.created_at);
                const bare = !m.voice_path && !replies[m.id], big = bare && !m.attachment_path && onlyEmoji(m.body ?? "");
                const who = !mine && room.kind === "group";
                return (
                <React.Fragment key={m.id}>
                {dayOf(m.created_at) !== dayOf(messages[i - 1]?.created_at) && <p className="wc84-day">{dayName(m.created_at)}</p>}
                <div
                  data-acts={acts === m.id}
                  data-last={i === messages.length - 1}
                  onClick={(e) => tapped(m, e)}
                  className={`wc6-bubble ${mine ? "mine" : ""} ${first ? "" : "grouped"} ${end ? "wc88-end" : ""} ${who ? "wc88-who" : ""}`}
                >
                  {who && first && <span className="wc6-muted wc88-name">@{person(m.sender_id).label}</span>}
                  <div className={`wc6-bubble-body ${big ? "wc88-big" : bare && m.attachment_path && !m.body?.trim() ? "wc88-photo" : ""}`} style={big ? undefined : bubbleStyle(lookFor(m.sender_id))}>
                    {who && end && <Avatar label={person(m.sender_id).label} src={person(m.sender_id).avatarUrl ?? null} />}
                    {hearted === m.id && <span aria-hidden className="wc84-heart">❤️</span>}
                    {replies[m.id] && (() => {
                      const quoted = messages.find((x) => x.id === replies[m.id]);
                      return (
                        <div className="wc65-quote" aria-label="Replying to">
                          <strong>@{quoted ? person(quoted.sender_id).label : "member"}</strong>{" "}
                          {quoted ? quoted.body || (quoted.voice_path ? "Voice note" : "Photo or video") : "Earlier message"}
                        </div>
                      );
                    })()}
                    {m.body}
                    {m.attachment_path && <ChatMedia client={db} path={m.attachment_path} kind={m.attachment_kind ?? "image"} />}
                    {m.voice_path && (
                      <LibraryAudio client={db} bucket="wc3-voice" path={m.voice_path} />
                    )}
                  </div>
                  {(() => {
                    const counts = REACTION_EMOJI.map((e) => ({
                      e,
                      n: reactions.filter((x) => x.message_id === m.id && x.emoji === e).length,
                      mine: reactions.some((x) => x.message_id === m.id && x.emoji === e && x.user_id === p.currentUserId),
                    })).filter((x) => x.n > 0);
                    return counts.length ? (
                      <div className="wc65-reactions">
                        {counts.map((x) => (
                          <button
                            key={x.e}
                            type="button"
                            className="wc65-chip"
                            aria-pressed={x.mine}
                            aria-label={`${x.e} ${x.n}`}
                            disabled={a.busy}
                            onClick={() => void react(m, x.e)}
                          >
                            {x.e}{x.n > 1 && ` ${x.n}`}
                          </button>
                        ))}
                      </div>
                    ) : null;
                  })()}
                  {room?.kind === "group" && p.currentUserId && <StickerChips chatId={active} messageId={m.id} userId={p.currentUserId} />}
                  <div className="wc65-actions">
                    <time className="wc6-muted" dateTime={m.created_at}>
                      {new Date(m.created_at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </time>
                    <button type="button" className="wc65-act" aria-label="React to message" onClick={() => setReacting(reacting === m.id ? "" : m.id)}><SmilePlus aria-hidden size={16} /></button>
                    <button type="button" className="wc65-act" aria-label="Reply to message" onClick={() => setReplyTo(m)}><Reply aria-hidden size={16} /></button>
                    {canPin && !pinned.some((x) => x.id === m.id) && (
                      <button type="button" className="wc65-act" aria-label="Pin message" disabled={a.busy} onClick={() => void pin(m, true)}><Pin aria-hidden size={15} /></button>
                    )}
                    {p.onReport && m.sender_id !== p.currentUserId && (
                      <button type="button" className="wc65-act" aria-label="Report message" aria-expanded={reportOf === m.id} onClick={() => setReportOf(reportOf === m.id ? "" : m.id)}><Flag aria-hidden size={15} /></button>
                    )}
                    {room?.kind === "group" && !!m.body?.trim() && <QuoteButton chatId={active} messageId={m.id} />}
                  </div>
                  {reportOf === m.id && p.onReport && (
                    <div className="wc65-picker" role="group" aria-label="What's wrong with this message?">
                      {REPORT_REASONS.map((reason) => (
                        <button key={reason} type="button" style={{ fontSize: 13, minHeight: 32 }} onClick={() => { setReportOf(""); void p.onReport?.(m.sender_id, m.body?.trim() || (m.voice_path ? "(voice note)" : "(photo or video)"), reason); }}>{reason}</button>
                      ))}
                    </div>
                  )}
                  {reacting === m.id && (
                    <div className="wc65-picker" role="group" aria-label="Choose a reaction">
                      {REACTION_EMOJI.map((e) => (
                        <button key={e} type="button" aria-label={`React ${e}`} disabled={a.busy} onClick={() => void react(m, e)}>{e}</button>
                      ))}
                      {room?.kind === "group" && <StickerChoices chatId={active} messageId={m.id} onPicked={() => setReacting("")} />}
                    </div>
                  )}
                </div>
                </React.Fragment>
                );
              })}
              <div ref={bottom} />
            </div>
            {emoji && (
              <div className="wc6-emoji">
                {["❤️", "😂", "🔥", "😭", "👀", "🙏", "✨", "<3", ":)", ":D", ":P", "^_^"].map((x) => (
                  <Button key={x} aria-label={`Add ${x}`} onClick={() => setDraft((d) => d + x)}>
                    {x}
                  </Button>
                ))}
              </div>
            )}
            {replyTo && (
              <div className="wc6-row wc65-replying">
                <span className="wc6-grow">
                  Replying to @{person(replyTo.sender_id).label}: {replyTo.body.slice(0, 60) || (replyTo.voice_path ? "Voice note" : "Photo or video")}
                </span>
                <Button type="button" aria-label="Cancel reply" onClick={() => setReplyTo(null)}>×</Button>
              </div>
            )}
            {attachment && <>
              <MediaPreview file={attachment} />
              <div className="wc6-row wc64-pending"><span className="wc6-grow">{attachment.name}</span><Button type="button" aria-label="Remove attachment" disabled={a.busy} onClick={() => { setAttachment(null); if (attachmentRef.current) attachmentRef.current.value = ""; }}>×</Button></div>
            </>}
            {voice && (
              <div className="wc6-row">
                <span className="wc6-grow">Voice note · {voice.seconds}s</span>
                <Button onClick={() => setVoice(null)}>Discard</Button>
              </div>
            )}
            <form
              className="wc6-composer"
              onSubmit={(e) => {
                e.preventDefault();
                void a.run(async () => {
                  if (recording) throw new Error("Finish recording first.");
                  if (!draft.trim() && !voice && !attachment) return;
                  if (attachment) {
                    const sendingTo = active;
                    setReplyTo(null);
                    await sendChatMedia(db, sendingTo, p.currentUserId, attachment, draft);
                    if (activeRef.current === sendingTo) {
                      setAttachment(null); setDraft("");
                      if (attachmentRef.current) attachmentRef.current.value = "";
                      await loadMessages(sendingTo);
                    }
                    return;
                  }
                  let path: string | null = null;
                  if (voice) {
                    path = `${active}/${p.currentUserId}/${crypto.randomUUID()}.${voice.blob.type.includes("mp4") ? "m4a" : "webm"}`;
                    const up = await db.storage
                      .from("wc3-voice")
                      .upload(path, voice.blob, { contentType: voice.blob.type });
                    check(up.error);
                  }
                  try {
                    const r = await db.rpc("wc3_send", {
                      p_chat: active,
                      p_body: voice ? "" : draft.trim(),
                      p_voice: path,
                      p_seconds: voice?.seconds ?? null,
                    });
                    check(r.error);
                    if (replyTo && typeof r.data === "string") {
                      const link = await db.rpc("wc65_set_reply", { p_message: r.data, p_reply_to: replyTo.id });
                      setReplyTo(null);
                      check(link.error);
                    }
                  } catch (e) {
                    if (path) await db.storage.from("wc3-voice").remove([path]);
                    throw e;
                  }
                  if (!voice) setDraft("");
                  setVoice(null);
                  await loadMessages(active);
                });
              }}
            >
              <Button
                className="wc6-icon"
                type="button"
                aria-label="Emoticons"
                onClick={() => setEmoji(!emoji)}
              >
                <Smile aria-hidden size={20} />
              </Button>
              <input ref={attachmentRef} className="wc64-file" type="file" accept="image/*,video/*,.heic,.heif,.mov,.mp4" aria-label="Photo or video attachment" disabled={a.busy || recording || Boolean(voice)} onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const conversation = active;
                e.currentTarget.value = "";
                void a.run(async () => {
                  const prepared = await prepareChatMedia(file);
                  if (activeRef.current === conversation) setAttachment(prepared);
                });
              }} />
              <Button type="button" className="wc6-icon" title="Attach photo or video" aria-label="Attach photo or video" disabled={a.busy || recording || Boolean(voice)} onClick={() => attachmentRef.current?.click()}><ImagePlus aria-hidden size={20} /></Button>
              <input
                aria-label="Message"
                disabled={a.busy}
                placeholder="Message…"
                maxLength={1000}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              {/* One button at the end: a mic until there is something to send. */}
              {recording || !writing ? (
              <Button
                className={`wc6-icon ${recording ? "wc88-rec" : ""}`}
                type="button"
                aria-label={recording ? "Stop recording" : "Record voice note"}
                disabled={a.busy || Boolean(attachment)}
                onClick={() => void record()}
              >
                {recording ? <Square aria-hidden size={16} fill="currentColor" /> : <Mic aria-hidden size={20} />}
              </Button>
              ) : (
              <Button
                className="wc6-icon wc84-send"
                aria-label="Send message"
                type="submit"
                disabled={a.busy || recording || (!draft.trim() && !voice && !attachment)}
              >
                <ArrowUp aria-hidden size={19} strokeWidth={2.6} />
              </Button>
              )}
            </form>
            <ErrorLine text={a.error} />
          </>
        )}
      </main>
    </div>
  );
}
export function MessageSpot(
  p: Base & { currentUserId: string; people?: PersonOption[]; initialRecipientId?: string; /** Words instead of the envelope. */ label?: string },
) {
  const [open, setOpen] = useState(false),
    Button = p.Button ?? NativeButton;
  return (
    <Surface>
      <Button
        className={p.label ? "wc6-action" : "wc6-icon"}
        aria-label={p.label ?? "Open messages"}
        title="Messages"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {p.label ?? "✉"}
      </Button>
      {open && <MessagesPanel {...p} onClose={() => setOpen(false)} />}
    </Surface>
  );
}
