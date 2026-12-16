import { FEEDBACK_V } from './feedback';
import { supabase } from './supabase';
import type { AppStateResponse, Cat, Cost, Gender } from './types';

/* One wrapper per database function in web/schema-app.sql. The app never touches a table directly. */
async function call<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

/* The Edge Functions in web/supabase/functions, with the message the function sent back when it refuses. */
async function edge<T = unknown>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let m = error.message;
    try { const j = await (error as { context?: Response }).context?.json(); if (j?.error) m = j.error; } catch {}
    throw new Error(m);
  }
  return data as T;
}

/* What face-start hands over: an AWS liveness session and credentials that can only stream video to it (15 min). */
export type FaceSession = {
  sessionId: string; region: string;
  credentials: { accessKeyId: string; secretAccessKey: string; sessionToken: string; expiration: string };
};

export type NewPlan = {
  cat: Cat; desc: string; cap: number; when: number; aud: Gender[] | null; venue: string;
  cost: Cost; total?: number | null; lat?: number | null; lng?: number | null; repeat?: string | null;
  dur?: number;   // hours, 1 to 24
  tpl?: string | null;   // posted from this ready plan (people who said they'd join hear about it)
};

export type ProfileInput = {
  name?: string; last_name?: string; dob?: string; gender?: Gender; hood?: string; lat?: number; lng?: number; job?: string;
  bio?: string; ints?: string[]; avail?: string[]; emo?: string; usage_ok?: boolean; onboarded?: boolean; consent?: boolean;
};

export const api = {
  appState: (act?: string | null) => call<AppStateResponse>('app_state', act ? { p_act: act } : {}),
  inviteInfo: (act: string) => call<'gone' | 'past' | 'audience' | 'verify' | 'ok'>('invite_info', { p_act: act }),
  saveProfile: (p: ProfileInput) => call<{ error?: 'under18' } | null>('save_profile', { p }),
  acceptTerms: () => call('accept_terms'),
  saveState: (s: Record<string, unknown>) => call('save_state', { s }),
  postActivity: (p: NewPlan) => call<string>('post_activity', { p }),
  editActivity: (act: string, p: NewPlan) => call('edit_activity', { p_act: act, p }),
  cancelActivity: (act: string) => call('cancel_activity', { p_act: act }),
  /* "I'd join if someone hosts this" on a ready plan, or taking it back */
  wantTemplate: (tpl: string, on: boolean) => call('want_template', { p_tpl: tpl, p_on: on }),
  requestJoin: (act: string, note: string) => call<'pending' | 'accepted'>('request_join', { p_act: act, p_note: note }),
  withdrawRequest: (act: string) => call('withdraw_request', { p_act: act }),
  decideRequest: (req: string, accept: boolean) => call('decide_request', { p_req: req, p_accept: accept }),
  leaveActivity: (act: string, reason: string) => call('leave_activity', { p_act: act, p_reason: reason }),
  removeMember: (act: string, user: string, reason: string) => call('remove_member', { p_act: act, p_user: user, p_reason: reason }),
  /* the host's answer to "relist the spot?" after someone left a full plan */
  relistSpot: (act: string, relist: boolean) => call('relist_spot', { p_act: act, p_relist: relist }),
  sendMessage: (act: string, body: string | null, poll?: { q: string; opts: string[] }) =>
    call('send_message', { p_act: act, p_body: body, p_poll: poll ?? null }),
  vote: (msg: number, opt: number) => call('vote', { p_msg: msg, p_opt: opt }),
  /* a member the host marked as there: the plan and the host */
  rateActivity: (act: string, ok: 'yes' | 'no', stars: number, hostStars: number) =>
    call('rate_activity', { p_act: act, p_ok: ok, p_stars: stars, p_people: null, p_host_stars: hostStars }),
  /* the host, after the plan: a rating, and everyone marked as there or a no-show */
  recordAttendance: (act: string, ok: 'yes' | 'no', stars: number, people: Record<string, 'show' | 'noshow'>) =>
    call('record_attendance', { p_act: act, p_ok: ok, p_stars: stars, p_people: people }),
  /* marked a no-show: what happened, or that it's wrong */
  noshowReply: (act: string, reply: string, dispute: boolean) => call('noshow_reply', { p_act: act, p_reply: reply, p_dispute: dispute }),
  report: (o: { target?: string | null; act?: string | null; msg?: number | null; reason: string; note?: string }) =>
    call('report', { p_target: o.target ?? null, p_act: o.act ?? null, p_msg: o.msg ?? null, p_reason: o.reason, p_note: o.note ?? '' }),
  blockUser: (user: string) => call('block_user', { p_user: user }),
  unblockUser: (user: string) => call('unblock_user', { p_user: user }),
  readNotifications: (ids: string[] | null) => call('read_notifications', { p_ids: ids }),
  /* a reminder the app makes for you; the key stops the same one being made twice (by the app or the website) */
  addNotification: (n: { kind: 'update' | 'remind'; title: string; tag: string; tone: string; act: string | null; body: string; flags: ('check' | 'safe' | 'chat')[]; key: string }) =>
    call('add_notification', { p_kind: n.kind, p_title: n.title, p_tag: n.tag, p_tone: n.tone, p_act: n.act, p_body: n.body, p_flags: n.flags, p_key: n.key }),  savePushToken: (token: string, platform: string) => call('save_push_token', { p_token: token, p_platform: platform }),
  forgetPushToken: (token: string) => call('forget_push_token', { p_token: token }),
  verifySimulated: (kind: 'face' | 'kyc') => call('verify_simulated', { p_kind: kind, p_pass: true, p_consent: true }),
  /* the live face check, the same steps as CHECKS.live in web/app.js */
  /* consent_v 2: the wording that says a frame from a failed scan is kept for the team to review (verify.tsx) */
  faceStart: () => edge<FaceSession | { status: 'review' }>('face-start', { consent: true, consent_v: 2 }),
  /* phone sign-in codes go through otp-verify, which pauses a number for an hour after 5 wrong codes */
  otpPaused: (phone: string) => edge<{ until?: number }>('otp-verify', { phone, check: true }),
  otpVerify: (phone: string, token: string) =>
    edge<{ session: { access_token: string; refresh_token: string } }>('otp-verify', { phone, token }),
  /* the one-time welcome email (supabase/functions/welcome-email, at the address WELCOME_FN in _layout.tsx); it checks
     itself whether to send */
  welcome: (fn: string) => edge<{ sent: boolean; why?: string }>(fn, {}),
  faceResult: (sessionId: string) => edge<{ status: 'passed' | 'failed' | 'review' | 'wait'; reason: string | null; message: string | null }>('face-result', { sessionId }),
  /* photo 1 (the profile picture) or 2: a path in the avatars bucket, or null to clear it; clearing photo 1 clears both
     and shows the first letter of the name (set_photo in web/schema-app.sql) */
  setPhoto: (path: string | null, slot: 1 | 2 = 1) =>
    call<{ old: string | null; old2: string | null; face_reset: boolean }>('set_photo', { p_path: path, p_slot: slot }),
  deleteMyAccount: () => call('delete_my_account'),
  /* the feedback sheet (source 'app:<where it was opened>') or a line on why after a quick question ('micro:<moment>');
     sending means the required consent box was ticked */
  sendFeedback: (p: { rating?: number; improve?: string | null; would_use?: string | null; consent_quote?: boolean; consent_contact?: boolean; source: string }) =>
    call('send_feedback', { p: { consent_store: true, consent_version: FEEDBACK_V, ...p } }),
};

/* Plain-language errors, the same wording as friendly() in web/app.js. */
export function friendly(e: unknown): string {
  const m = String((e as { message?: string })?.message ?? e ?? '');
  if (/Failed to fetch|NetworkError|Load failed|Network request failed/i.test(m)) return "Can't reach Overhere. Check your connection and try again.";
  if (/captcha/i.test(m)) return "The security check didn't go through. Please try again in a minute.";
  if (/JWT|sign in again|not signed|refresh token/i.test(m)) return 'Please sign in again.';
  if (/phone (signups|provider|logins?) .*disabled|unsupported phone provider/i.test(m)) return "Phone sign-in isn't switched on yet. Please use email for now.";
  if (/(error|fail).*send.*(sms|otp)|sms.*(fail|error)|invalid phone/i.test(m)) return "We couldn't send the SMS. Check the number, or try again in a minute.";
  if (/token has expired|otp.*(expired|invalid)|invalid.*(otp|token)/i.test(m)) return 'That code is wrong or has expired. Check it, or tap Resend code.';
  if (/violates|invalid input|syntax|permission denied|does not exist|schema cache/i.test(m)) return 'Something there was not accepted. Please check it and try again.';
  return m && m.length < 160 ? m : 'Something went wrong. Please try again.';
}
