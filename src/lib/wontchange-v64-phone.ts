export function normalizeRecoveryPhone(value: string) {
  const phone = value.replace(/[\s()-]/g, "");
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new Error("Enter a phone number with its country code, such as +1 555 123 4567.");
  return phone;
}
// Phone recovery stays hidden until an SMS sender is configured and the owner turns the switch on.
export function phoneRecoveryEnabled(env: Record<string, string | undefined>) {
  if ((env["WC64_PHONE_RECOVERY"] ?? "").trim().toLowerCase() !== "on") return false;
  const key = env["SUPABASE_PUBLISHABLE_KEY"] ?? env["SUPABASE_ANON_KEY"];
  return Boolean(env["SUPABASE_URL"] && key);
}
export function validatePhoneReset(input: {phone: string; code: string; password: string}) {
  const phone = normalizeRecoveryPhone(input.phone);
  if (!/^\d{6,10}$/.test(input.code)) throw new Error("Enter the verification code from your text message.");
  if (input.password.length < 8 || input.password.length > 128) throw new Error("Use a password between 8 and 128 characters.");
  return {phone, code: input.code, password: input.password};
}
type VerifiedUser = {id: string; phone?: string; phone_confirmed_at?: string};
type ProofClient = {auth: {verifyOtp: (input: {phone:string;token:string;type:"sms"}) => Promise<{data:{user:VerifiedUser|null;session:{access_token:string}|null};error:unknown}>}};
type AdminClient = {auth: {admin: {updateUserById: (id:string, input:{password:string})=>Promise<{error:unknown}>;signOut:(jwt:string,scope:"global")=>Promise<{error:unknown}>}}};
// The target identity comes only from the auth service's fresh, single-use SMS proof.
export async function resetPasswordWithSms(proof: ProofClient, loadAdmin:()=>Promise<AdminClient>, raw:{phone:string;code:string;password:string}) {
  const data = validatePhoneReset(raw);
  const verified = await proof.auth.verifyOtp({phone:data.phone,token:data.code,type:"sms"});
  const user = verified.data.user;
  if (verified.error || !user || !verified.data.session || !user.phone_confirmed_at || normalizeRecoveryPhone(`+${user.phone?.replace(/^\+/, "") ?? ""}`) !== data.phone) throw new Error("The code is invalid or expired. Request a new code.");
  const admin = await loadAdmin();
  const update = await admin.auth.admin.updateUserById(user.id,{password:data.password});
  if (update.error) throw new Error("Unable to reset your password. Request a new code and try again.");
  await admin.auth.admin.signOut(verified.data.session.access_token,"global");
  return {ok:true};
}