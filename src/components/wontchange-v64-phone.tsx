import React, { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import type { Client } from "./wontchange-all-in-one";
import type { ButtonComponent } from "./wontchange-v6-social";
import { normalizeRecoveryPhone } from "../lib/wontchange-v64-phone";
import { phoneRecoveryStatus } from "../lib/wontchange-v64-phone-status.functions";

// Hidden until the owner turns the switch on: no dead buttons before an SMS sender exists.
export function usePhoneRecoveryEnabled() {
  const check = useServerFn(phoneRecoveryStatus);
  const { data } = useQuery({
    queryKey: ["wc64-phone-recovery-status"],
    queryFn: () => check(),
    staleTime: 60_000,
    retry: false,
  });
  return data?.enabled === true;
}

export function PhoneVerification({client,Button,recover}:{client:Client;Button:ButtonComponent;recover?:(data:{phone:string;code:string;password:string})=>Promise<{ok:boolean}>}) {
  const [phone,setPhone]=useState("");
  const [code,setCode]=useState("");
  const [password,setPassword]=useState("");
  const [confirmation,setConfirmation]=useState("");
  const [sent,setSent]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [cooldown,setCooldown]=useState(0);
  const pending=useRef(false);
  useEffect(()=>{if(!cooldown)return;const timer=setTimeout(()=>setCooldown(c=>c-1),1000);return()=>clearTimeout(timer);},[cooldown]);
  const run=async(fn:()=>Promise<void>)=>{if(pending.current)return;pending.current=true;setBusy(true);setError("");setNotice("");try{await fn();}catch(e){setError(e instanceof Error?e.message:"Verification failed.");}finally{pending.current=false;setBusy(false);}};
  const send=()=>void run(async()=>{
    if(cooldown>0)throw new Error(`Wait ${cooldown} seconds before requesting another code.`);
    const normalized=normalizeRecoveryPhone(phone);
    const result=recover ? await client.auth.signInWithOtp({phone:normalized,options:{shouldCreateUser:false}}) : await client.auth.updateUser({phone:normalized});
    if(result.error)throw new Error("Text verification is unavailable. Use email recovery or try again later.");
    setPhone(normalized);setCode("");setSent(true);setCooldown(60);
    setNotice(recover?"If this number is linked to an account, a code has been sent.":"Verification code sent.");
  });
  return <section className="mt-6 border-t border-border pt-6">
    <h2 className="text-base font-bold">{recover?"RESET BY PHONE":"RECOVERY PHONE"}</h2>
    <form className="mt-3 grid gap-3" onSubmit={e=>{e.preventDefault();if(!sent){send();return;}void run(async()=>{
      if(!/^\d{6,10}$/.test(code))throw new Error("Enter the code from your text message.");
      if(recover){if(password!==confirmation)throw new Error("Passwords do not match.");await recover({phone:normalizeRecoveryPhone(phone),code,password});setNotice("Password reset. Sign in with your email and new password.");setPassword("");setConfirmation("");}
      else{const result=await client.auth.verifyOtp({phone:normalizeRecoveryPhone(phone),token:code,type:"phone_change"});if(result.error)throw new Error("The code is invalid or expired.");setNotice("Recovery phone verified.");}
      setCode("");setSent(false);
    });}}>
      <label className="grid gap-1 text-sm">Phone number<input type="tel" autoComplete="tel" required disabled={busy||sent} value={phone} placeholder="+1 555 123 4567" className="w-full rounded-md border border-border bg-background p-3 text-foreground" onChange={e=>setPhone(e.target.value)}/></label>
      {sent&&<><label className="grid gap-1 text-sm">Verification code<input required inputMode="numeric" autoComplete="one-time-code" maxLength={10} value={code} className="w-full rounded-md border border-border bg-background p-3 text-foreground" onChange={e=>setCode(e.target.value)}/></label>
        {recover&&<><label className="grid gap-1 text-sm">New password<input required type="password" autoComplete="new-password" minLength={8} maxLength={128} value={password} className="w-full rounded-md border border-border bg-background p-3 text-foreground" onChange={e=>setPassword(e.target.value)}/></label><label className="grid gap-1 text-sm">Confirm new password<input required type="password" autoComplete="new-password" value={confirmation} className="w-full rounded-md border border-border bg-background p-3 text-foreground" onChange={e=>setConfirmation(e.target.value)}/></label></>}
      </>}
      <Button type="submit" disabled={busy}>{busy?"Please wait…":sent?(recover?"Reset password":"Verify phone"):"Send verification code"}</Button>
      {sent&&<div className="flex flex-wrap gap-3"><Button type="button" disabled={busy||cooldown>0} onClick={send}>{cooldown?`Resend in ${cooldown}s`:"Resend code"}</Button><Button type="button" disabled={busy} onClick={()=>{setSent(false);setCode("");setNotice("");}}>Change number</Button></div>}
      {notice&&<p role="status" className="text-sm">{notice}</p>}{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    </form>
  </section>;
}