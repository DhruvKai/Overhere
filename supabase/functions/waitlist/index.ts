// The waitlist page (waitlist.html) calls this; nobody signs in, so it is deployed with --no-verify-jwt.
//   {first_name, email, city, area?, source?, age_ok, privacy_ok, captcha}
//        -> {ok: true, mail: 'sent' | 'recent' | 'failed'}, or {error, field?}
//        'recent': this address was emailed under a minute ago, or 5 times today, so nothing was sent
//        and the first email goes, with a "Confirm my place" button
//   {confirm: '<token from the email>'}  -> {ok: true, first_name}, or {ok: false} when the link isn't one of ours;
//        and the second email goes, once: "you're on the waitlist"
// An address that is already on the list gets the same answer as a new one, so the form can't be used to look people up.
// Needs the secrets RESEND_API_KEY (as for the welcome email) and TURNSTILE_SECRET_KEY (the secret of the site key in
// config.js). Without the CAPTCHA secret it refuses sign-ups: an open form that emails any address would be abused.
import { admin, corsHeaders, env, guard, json, smallJson } from '../_shared/common.ts';
import { confirmEmail, type Mail, welcomeEmail } from './email.ts';

const FROM = Deno.env.get('WAITLIST_FROM') ?? 'Overhere <hello@mail.overhere.social>';
const PAGE = Deno.env.get('WAITLIST_URL') ?? 'https://overhere.social/waitlist';
const SOURCES = ['instagram', 'linkedin', 'reddit', 'threads', 'friend', 'other'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Every field allows only the characters it needs, so markup, code, spreadsheet formulas and invisible or look-alike
// characters are refused here. Nothing relies on that alone: the database gets values, never SQL text, and the emails and
// the dashboard escape what they show.
const EMAIL = /^[a-z0-9_](?:[a-z0-9_'+&-]|\.(?![.@])){0,63}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/i;
// a city or an area, in any script: "Sector 21-B, Phase 2 (near gate #4)"
const PLACE = /^[\p{L}\p{N}][\p{L}\p{M}\p{N}‌‍ '‘’.,()\/&#:–—-]*$/u;
const TWICE = /(['‘’-])\1/; // "--" or "''"
// Letters of any script. A name goes into an email to an address nobody has confirmed yet, so nothing that a mail app
// would turn into a link ("win.example.com") may pass.
const NAME = /^\p{L}[\p{L}\p{M}‌‍ '’.-]*$/u;

// one line of plain text: no control characters, single spaces
const line = (v: unknown) => typeof v === 'string' ? v.normalize('NFC').replace(/[\p{Cc}\s]+/gu, ' ').trim() : '';
const length = (s: string) => [...s].length;

/** The answers, tidied, or the first problem. The same rules and words as waitlist.js. */
function check(b: Record<string, unknown>) {
  const first_name = line(b.first_name), email = line(b.email).toLowerCase(), city = line(b.city), area = line(b.area);
  const bad = (field: string, error: string) => ({ field, error });
  if (!first_name) return bad('first_name', 'Please enter your first name.');
  if (length(first_name) > 40 || !NAME.test(first_name) || TWICE.test(first_name) || /\.\p{L}{2}/u.test(first_name)) return bad('first_name', 'Please use letters only for your first name.');
  if (email.length > 120 || !EMAIL.test(email)) return bad('email', 'Please enter a valid email address.');
  if (length(city) < 2 || length(city) > 60 || !/\p{L}/u.test(city)) return bad('city', 'Please add your city so we know when to invite you.');
  if (!PLACE.test(city) || TWICE.test(city)) return bad('city', 'Please use letters, numbers and simple punctuation for your city.');
  if (length(area) > 80) return bad('area', 'Please use 80 characters or fewer for your area.');
  if (area && (!PLACE.test(area) || TWICE.test(area))) return bad('area', 'Please use letters, numbers and simple punctuation for your area.');
  if (b.source != null && b.source !== '' && !SOURCES.includes(b.source as string)) return bad('source', 'Please pick one of the options.');
  if (b.age_ok !== true) return bad('age_ok', "Please confirm you're 18 or older to join.");
  if (b.privacy_ok !== true) return bad('privacy_ok', 'Please agree to the Privacy Policy to join.');
  return { row: { first_name, email, city, area: area || null, source: (b.source as string) || null, age_ok: true, privacy_ok: true } };
}

async function human(token: unknown): Promise<boolean> {
  const secret = env('TURNSTILE_SECRET_KEY');
  if (typeof token !== 'string' || !token) return false;
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret, response: token }),
    signal: AbortSignal.timeout(8000),
  });
  const j = await r.json();
  if (!j.success) console.warn('captcha refused', JSON.stringify(j['error-codes'] ?? []));
  return j.success === true;
}

async function send(to: string, mail: Mail): Promise<boolean> {
  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) { console.error('waitlist email skipped: no RESEND_API_KEY'); return false; }
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM, to: [to], ...mail }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) console.error('waitlist email refused', r.status, (await r.text()).slice(0, 300));
    return r.ok;
  } catch (e) {
    console.error('waitlist email failed', (e as Error).message);
    return false;
  }
}

Deno.serve(async (req) => {
  const early = guard(req);
  if (early) return early;
  const h = corsHeaders(req);
  try {
    let body: Record<string, unknown>;
    try { body = await smallJson(req); } catch { return json({ error: 'Something went wrong. Please try again.' }, 400, h); }
    const db = admin();

    if ('confirm' in body) {
      if (typeof body.confirm !== 'string' || !UUID.test(body.confirm)) return json({ ok: false }, 200, h);
      const { data, error } = await db.rpc('waitlist_confirm_service', { p_token: body.confirm });
      if (error) throw error;
      if (!data.ok) return json({ ok: false }, 200, h);
      // if this email fails they are still on the list, and opening the link again retries it
      if (data.send && !await send(data.email, welcomeEmail(data.first_name))) {
        await db.rpc('waitlist_unsent_service', { p_token: body.confirm, p_mail: 'welcome' });
      }
      return json({ ok: true, first_name: data.first_name }, 200, h);
    }

    const c = check(body);
    if (!('row' in c)) return json(c, 400, h);
    if (!await human(body.captcha)) return json({ error: 'The security check failed. Please try again.' }, 400, h);

    const { data, error } = await db.rpc('waitlist_join_service', { p: c.row });
    if (error) throw error;
    if (data.busy) return json({ error: 'A lot of people are joining right now. Please try again in an hour.' }, 429, h);
    if (!data.send) return json({ ok: true, mail: 'recent' }, 200, h);
    const sent = await send(c.row!.email, confirmEmail(data.first_name, `${PAGE}?confirm=${data.token}`));
    if (!sent) await db.rpc('waitlist_unsent_service', { p_token: data.token, p_mail: 'confirm' });
    return json({ ok: true, mail: sent ? 'sent' : 'failed' }, 200, h);
  } catch (e) {
    console.error('waitlist', (e as Error).message);
    return json({ error: 'Something went wrong. Please try again.' }, 500, h);
  }
});
