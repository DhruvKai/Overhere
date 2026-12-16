create table if not exists profiles (
  id          uuid primary key,
  is_sample   boolean not null default false,
  email       text,                                         -- private, never sent to other people
  name        text not null check (char_length(name) between 1 and 40),
  dob         date not null check (dob <= current_date - interval '18 years'),
  gender      text not null check (gender in ('Woman','Man','Non-binary')),
  hood        text not null check (char_length(hood) between 1 and 80),  -- home area, e.g. "Koramangala, Bengaluru"
  lat         double precision,                             -- its centre (rounded to about 1 km); null only on old rows
  lng         double precision,
  job         text not null default '' check (char_length(job) <= 40),
  bio         text not null default '' check (char_length(bio) <= 300),
  ints        text[] not null default '{}' check (ints <@ array['Movies','Cafe / Food','Concerts']),
  avail       text[] not null default '{}' check (avail <@ array['Weekday evenings','Weekend days','Weekend evenings','Late nights']),
  emo         text not null default '' check (char_length(emo) <= 16),
  face        boolean not null default false,               -- face check passed; only set by the server (see verifications)
  kyc         boolean not null default false,               -- ID check passed; only set by the server
  onboarded   boolean not null default false,
  trust_met   int not null default 0,                       -- meetups before the app (sample people only)
  trust_shows int not null default 0,
  hist        jsonb not null default '[]',                  -- past plans before the app (sample people only)
  state       jsonb not null default '{}' check (pg_column_size(state) <= 60000),  -- private settings: alerts, follows, trusted contact...
  consent_version text,                                     -- which consent text they agreed to, and when
  consent_at  timestamptz,
  created_at  timestamptz not null default now()
);

create table if not exists activities (
  id            uuid primary key default gen_random_uuid(),
  host          uuid not null references profiles(id) on delete cascade,
  cat           text not null check (cat in ('movies','cafe','concerts')),
  description   text not null check (char_length(description) between 1 and 160),
  cap           int  not null check (cap between 2 and 10),  -- people who can join, not counting the host (so 3 to 11 with them)
  starts_at     timestamptz not null,
  audience      text[] check (audience is null or (cardinality(audience) between 1 and 3 and audience <@ array['Woman','Man','Non-binary'])),  -- null = everyone
  venue         text not null check (char_length(venue) between 1 and 120),
  cost          text not null check (cost in ('split','own','host')),
  total         int check (total between 0 and 1000000),
  hood          text not null check (char_length(hood) between 1 and 80),  -- the host's home area when posted
  lat           double precision,                            -- where the venue is; null only on plans from before
  lng           double precision,
  repeat        text check (repeat in ('weekly','biweekly','monthly')),
  status        text not null default 'open' check (status in ('open','full')),
  next_id       uuid,                                        -- the next occurrence, once posted
  sample_period interval,                                    -- sample plans move forward by this once they pass
  created_at    timestamptz not null default now()
);
create index if not exists activities_starts_idx on activities (starts_at);
create index if not exists activities_host_idx on activities (host);

create table if not exists requests (
  id         uuid primary key default gen_random_uuid(),
  act        uuid not null references activities(id) on delete cascade,
  user_id    uuid not null references profiles(id) on delete cascade,
  note       text not null default '' check (char_length(note) <= 100),
  status     text not null check (status in ('pending','accepted','rejected','waitlist','left','removed')),
  created_at timestamptz not null default now(),
  unique (act, user_id)
);
create index if not exists requests_user_idx on requests (user_id);
alter table activities drop constraint if exists activities_repeat_check;
alter table activities add constraint activities_repeat_check check (repeat in ('weekly','biweekly','monthly'));
alter table requests drop constraint if exists requests_status_check;
alter table requests add constraint requests_status_check check (status in ('pending','accepted','rejected','waitlist','left','removed'));
alter table profiles drop constraint if exists profiles_hood_check;
alter table profiles add constraint profiles_hood_check check (char_length(hood) between 1 and 80);
alter table activities drop constraint if exists activities_hood_check;
alter table activities add constraint activities_hood_check check (char_length(hood) between 1 and 80);
alter table profiles add column if not exists lat double precision, add column if not exists lng double precision;
alter table activities add column if not exists lat double precision, add column if not exists lng double precision;
alter table profiles drop constraint if exists profiles_ll_check;
alter table profiles add constraint profiles_ll_check check ((lat is null) = (lng is null) and (lat is null or (lat between 6 and 37.5 and lng between 68 and 97.5)));
alter table activities drop constraint if exists activities_ll_check;
alter table activities add constraint activities_ll_check check ((lat is null) = (lng is null) and (lat is null or (lat between 6 and 37.5 and lng between 68 and 97.5)));
update profiles set hood = hood || ', Chandigarh',
  lat = case hood when 'Sector 22' then 30.73 else 30.74 end,
  lng = case hood when 'Sector 7' then 76.80 when 'Sector 22' then 76.77 else 76.78 end
where hood in ('Sector 17','Sector 7','Sector 22') and lat is null;
update activities set hood = hood || ', Chandigarh' where hood in ('Sector 17','Sector 7','Sector 22');
update profiles set hood = regexp_replace(hood, ', ([^,]+), \1$', ', \1') where hood ~ ', ([^,]+), \1$';

alter table activities drop constraint if exists activities_cat_check;
alter table activities add constraint activities_cat_check check (cat in ('fitness','movies','theatre','comedy','concerts','hangout',
  'cafe','adventure','outdoor','errands','work','selfcare','nightlife'));
alter table profiles drop constraint if exists profiles_ints_check;
update profiles set ints = array_replace(ints, 'Fitness and sport', 'Fitness') where 'Fitness and sport' = any(ints);
alter table profiles add constraint profiles_ints_check check (ints <@ array[
  'Fitness','Gym','Running','Yoga','Cycling','Sports','Adventure',
  'Trekking','Road trips','Camping','Outdoor leisure','Picnics','Walks','Photography','Cafe / Food','Street food',
  'New restaurants','Coffee','Brunch','Cooking','Movies','Theatre','Stand-up comedy','Concerts','Live music',
  'Karaoke','Dancing','Nightlife','Hangout','Board games','Video games','Art and craft','Books','Volunteering',
  'Work and study','Co-working','Language exchange','Chores and errands','Shopping','Self care','Meditation']);
alter table activities add column if not exists duration_h int not null default 2;
alter table activities drop constraint if exists activities_duration_check;
alter table activities add constraint activities_duration_check check (duration_h between 1 and 24);
/* A plan is at least 3 people: the host and 2 to 10 guests. Plans made when 1 guest was allowed (or shrunk to 1 by
   "don't refill the spot") go up to 2, so the check below passes; nothing is deleted. */
update activities set cap = 2 where cap < 2;
alter table activities drop constraint if exists activities_cap_check;
alter table activities add constraint activities_cap_check check (cap between 2 and 10);
alter table activities add column if not exists intent text not null default 'platonic';
alter table activities drop constraint if exists activities_intent_check;
alter table activities add constraint activities_intent_check check (intent in ('platonic'));

create table if not exists exit_events (
  id         uuid primary key default gen_random_uuid(),
  act        uuid not null references activities(id) on delete cascade,
  user_id    uuid not null references profiles(id) on delete cascade,
  kind       text not null check (kind in ('opt-out','removed','no-show')),
  reason     text not null default '' check (char_length(reason) <= 200),
  by_user    uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists exit_events_act_idx on exit_events (act);

create table if not exists relist_prompts (
  id          uuid primary key default gen_random_uuid(),
  act         uuid not null references activities(id) on delete cascade,
  exit_id     uuid references exit_events(id) on delete cascade,
  was_full    boolean not null default true,
  answer      text check (answer in ('yes','no')),
  answered_at timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists relist_prompts_act_idx on relist_prompts (act);

create table if not exists attendance (
  act        uuid not null references activities(id) on delete cascade,
  user_id    uuid not null references profiles(id) on delete cascade,
  status     text not null check (status in ('show','noshow')),
  reply      text check (char_length(reply) <= 300),
  disputed   boolean not null default false,
  marked_at  timestamptz not null default now(),
  replied_at timestamptz,
  primary key (act, user_id)
);
create index if not exists attendance_user_idx on attendance (user_id);

create table if not exists blocked_terms (
  term     text primary key check (char_length(term) between 2 and 60),
  added_at timestamptz not null default now()
);
insert into blocked_terms (term) values
  ('fuck*'),('motherfuck*'),('fck'),('fuk'),('shit'),('shitty'),('bullshit'),('bitch*'),('bastard*'),('asshole*'),('ass'),('arse'),
  ('dick'),('dickhead*'),('cock'),('cunt*'),('pussy'),('wank*'),('slut*'),('whore*'),('boobs'),('tits'),('titties'),('cum'),
  ('sex'),('sexy'),('horny'),('nudes'),('porn*'),('xxx'),('nsfw'),('onlyfans'),('sexting'),
  ('rape'),('rapist'),('escort'),('escorts'),('escort service'),('hooker'),('hookers'),('prostitute*'),('call girl'),('call girls'),
  ('hook up'),('hookup'),('hookups'),('one night stand'),('friends with benefits'),('fwb'),('no strings attached'),
  ('sugar daddy'),('sugar baby'),('sugar mommy'),('casual sex'),('looking for girlfriend'),('looking for a girlfriend'),
  ('looking for boyfriend'),('looking for a boyfriend'),('body massage'),
  ('nigger*'),('nigga'),('niggas'),('faggot*'),('retard'),('retarded'),('kill yourself'),('kys'),
  ('cocaine'),('heroin'),('mdma'),('ecstasy pills'),('lsd'),('meth'),('ganja'),('charas'),
  ('chutiya'),('chutiye'),('chutia'),('chut'),('bhenchod'),('behenchod'),('bhanchod'),('benchod'),('madarchod'),('maderchod'),
  ('madarjaat'),('bsdk'),('bhosdi*'),('bhosda'),('gandu'),('gaand'),('lund'),('lauda'),('lavda'),('loda'),('lodu'),('jhatu'),
  ('jhaant'),('chodu'),('randi'),('randwa'),('harami'),('haramkhor'),('kutiya')
on conflict (term) do nothing;

create table if not exists messages (
  id         bigint generated always as identity primary key,
  act        uuid not null references activities(id) on delete cascade,
  sender     uuid references profiles(id) on delete set null,
  sys        boolean not null default false,                 -- "Chat created", "Priya joined the chat"...
  body       text not null check (char_length(body) between 1 and 500),
  poll       jsonb,                                          -- {"q": "...", "opts": ["...", "..."]}
  created_at timestamptz not null default now()
);
create index if not exists messages_act_idx on messages (act);

create table if not exists poll_votes (
  msg     bigint not null references messages(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  opt     int not null check (opt between 0 and 3),
  primary key (msg, user_id)
);

create table if not exists notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references profiles(id) on delete cascade,
  kind       text not null check (kind in ('req','update','remind')),
  title      text not null check (char_length(title) <= 80),
  tag        text not null default '' check (char_length(tag) <= 30),
  tone       text not null default '' check (char_length(tone) <= 10),
  act        uuid,                                           -- no foreign key: the activity may be cancelled later
  body       text not null check (char_length(body) <= 400),
  flags      text[] not null default '{}',                   -- 'check', 'safe', 'chat'
  read       boolean not null default false,
  key        text check (char_length(key) <= 80),            -- stops the same reminder being sent twice
  created_at timestamptz not null default now(),
  unique (user_id, key)
);
create index if not exists notifications_user_idx on notifications (user_id, created_at desc);

create table if not exists push_tokens (
  token      text primary key check (char_length(token) <= 200),
  user_id    uuid references profiles(id) on delete cascade,
  platform   text not null default '' check (char_length(platform) <= 10),
  updated_at timestamptz not null default now()
);
create index if not exists push_tokens_user_idx on push_tokens (user_id);

create table if not exists ratings (
  act        uuid not null references activities(id) on delete cascade,
  rater      uuid not null references profiles(id) on delete cascade,
  ok         text not null check (ok in ('yes','no')),
  stars      int  not null check (stars between 1 and 5),
  people     jsonb not null default '{}',                    -- {"<person id>": "show" | "noshow"}
  created_at timestamptz not null default now(),
  primary key (act, rater)
);
alter table ratings add column if not exists host_stars int;
alter table ratings drop constraint if exists ratings_host_stars_check;
alter table ratings add constraint ratings_host_stars_check check (host_stars is null or host_stars between 1 and 5);

create table if not exists reports (
  id         uuid primary key default gen_random_uuid(),
  reporter   uuid references profiles(id) on delete set null,
  target     uuid,
  act        uuid,
  msg        bigint,
  msg_text   text,
  reason     text not null check (char_length(reason) <= 80),
  note       text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);
-- What the team decided (the Reports panel in addmin/, admin_act_report): open until someone looks at it. emailed says
-- the alert to the team went out (_report_email).
alter table reports add column if not exists status text not null default 'open';
alter table reports drop constraint if exists reports_status_check;
alter table reports add constraint reports_status_check check (status in ('open', 'dismissed', 'warned', 'suspended'));
alter table reports add column if not exists handled_at timestamptz;
alter table reports add column if not exists admin_note text not null default '' check (char_length(admin_note) <= 500);
alter table reports add column if not exists emailed boolean not null default false;
create index if not exists reports_open on reports (created_at) where status = 'open';

create table if not exists blocks (
  blocker uuid not null references profiles(id) on delete cascade,
  blocked uuid not null references profiles(id) on delete cascade,
  primary key (blocker, blocked)
);

create table if not exists profile_presets (
  email text primary key,
  data  jsonb not null
);

create table if not exists pings (
  user_id uuid primary key,
  at      timestamptz not null default now()
);

create table if not exists app_meta (
  k text primary key,
  v timestamptz not null
);

create table if not exists app_config (
  k text primary key,
  v text not null
);
insert into app_config (k, v) values
  ('face_check', 'simulated'),
  ('id_check', 'simulated'),
  ('prefill_email_signups', 'off'),
  ('push', 'off')
on conflict (k) do nothing;

create table if not exists verifications (
  id         uuid primary key default gen_random_uuid(),
  seq        bigint generated always as identity,          -- order of attempts
  user_id    uuid not null references profiles(id) on delete cascade,
  kind       text not null check (kind in ('face','kyc')),
  status     text not null check (status in ('started','passed','failed','review','approved','rejected','cooldown')),
  provider   text not null check (char_length(provider) <= 30),
  session_id text check (char_length(session_id) <= 200),
  score      numeric,
  detail     jsonb not null default '{}' check (pg_column_size(detail) <= 4000),
  created_at timestamptz not null default now()
);
create index if not exists verifications_user_idx on verifications (user_id, kind, created_at desc);
/* 'cooldown': the quiet pause after the first 5 failed tries (see _verify_pause). Adding a status keeps every row valid. */
alter table verifications drop constraint if exists verifications_status_check;
alter table verifications add constraint verifications_status_check
  check (status in ('started','passed','failed','review','approved','rejected','cooldown'));

alter table participants add column if not exists user_id uuid;
alter table profiles add column if not exists usage_ok boolean not null default false;
/* When the face check last passed. It lasts 6 months (_face_valid); _housekeeping then turns face off and asks for it
   again. People verified before this column existed get the time of their latest passed check, or now if none is
   recorded (simulated checks at sign-up), so nobody loses their check the moment this runs. */
alter table profiles add column if not exists face_at timestamptz;
update profiles p set face_at = coalesce((select max(v.created_at) from verifications v
                                          where v.user_id = p.id and v.kind = 'face' and v.status in ('passed', 'approved')), now())
where p.face and p.face_at is null;

alter table profiles add column if not exists photo text;
alter table profiles drop constraint if exists profiles_photo_check;
alter table profiles add constraint profiles_photo_check check (photo is null or photo ~ '^[0-9a-f-]{36}/[0-9a-z]{16}\.jpg$');
alter table profiles add column if not exists photo2 text;
alter table profiles add column if not exists last_name text not null default '' check (char_length(last_name) <= 40);
-- Suspended by the team after a report (admin_act_report): while set, they can't post, edit, ask to join or message
-- (_not_suspended), and their upcoming plans are hidden from new people (_eligible). Nothing of theirs is deleted.
alter table profiles add column if not exists suspended_at timestamptz;
alter table profiles add column if not exists suspended_note text not null default '' check (char_length(suspended_note) <= 500);
alter table profiles drop constraint if exists profiles_photo2_check;
alter table profiles add constraint profiles_photo2_check check (photo2 is null or photo2 ~ '^[0-9a-f-]{36}/[0-9a-z]{16}\.jpg$');
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 204800, array['image/jpeg'])
on conflict (id) do nothing;
drop policy if exists avatars_insert_own on storage.objects;
create policy avatars_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
              and name ~ '^[0-9a-f-]{36}/[0-9a-z]{16}\.jpg$');
drop policy if exists avatars_select_own on storage.objects;
create policy avatars_select_own on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists avatars_delete_own on storage.objects;
create policy avatars_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

alter table profiles        enable row level security;
alter table activities      enable row level security;
alter table requests        enable row level security;
alter table messages        enable row level security;
alter table poll_votes      enable row level security;
alter table notifications   enable row level security;
alter table ratings         enable row level security;
alter table reports         enable row level security;
alter table blocks          enable row level security;
alter table profile_presets enable row level security;
alter table pings           enable row level security;
alter table app_meta        enable row level security;
alter table app_config      enable row level security;
alter table verifications   enable row level security;
alter table push_tokens     enable row level security;
alter table exit_events     enable row level security;
alter table relist_prompts  enable row level security;
alter table attendance      enable row level security;
alter table blocked_terms   enable row level security;

revoke all on table profiles, activities, requests, messages, poll_votes, notifications, ratings, reports, blocks,
  profile_presets, pings, app_meta, app_config, verifications, push_tokens, exit_events, relist_prompts, attendance,
  blocked_terms from anon, authenticated;
grant select on table pings to authenticated;

drop policy if exists "see your own pings" on pings;
create policy "see your own pings" on pings for select to authenticated
  using (user_id = auth.uid() or user_id = '00000000-0000-0000-0000-000000000000');
do $$ begin alter publication supabase_realtime add table pings; exception when others then null; end $$;

drop policy if exists "anyone can sign up" on participants;
drop policy if exists "anyone can send feedback" on feedback;
drop policy if exists "anyone can log events" on events;
drop policy if exists "signed-in people can log events" on events;
revoke insert, update, delete on table participants, feedback, events from anon, authenticated;
create index if not exists events_session_idx on events (session_id, created_at);
create index if not exists events_participant_idx on events (participant_id, created_at);
alter table feedback add column if not exists source text;
alter table feedback alter column rating drop not null;
do $$ begin
  alter table feedback add constraint f_source check (source ~ '^(landing|app:[a-z]{1,12}|micro:[a-z_]{1,20})$');
exception when duplicate_object then null; end $$;

create extension if not exists pgcrypto with schema extensions;
create table if not exists admin_fails (at timestamptz not null default now());
alter table admin_fails enable row level security;
revoke all on table admin_fails from anon, authenticated;
create or replace function _admin_hash() returns trigger language plpgsql as $$
begin
  if new.pass !~ '^\$2[abxy]\$[0-9]{2}\$' then
    if char_length(new.pass) < 10 then raise exception 'Use a dashboard password of 10 or more characters'; end if;
    new.pass := extensions.crypt(new.pass, extensions.gen_salt('bf', 10));
  end if;
  return new;
end $$;
drop trigger if exists admin_secret_hash on admin_secret;
create trigger admin_secret_hash before insert or update on admin_secret for each row execute function _admin_hash();
update admin_secret set pass = pass where pass !~ '^\$2[abxy]\$[0-9]{2}\$';   -- hashes a password saved before this

create or replace function _uid() returns uuid language plpgsql stable as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'Please sign in again'; end if;
  return u;
end $$;

create or replace function _name(p uuid) returns text language sql stable as $$
  select coalesce((select name from profiles where id = p), 'Someone') $$;

create or replace function _is_sample(p uuid) returns boolean language sql stable as $$
  select coalesce((select is_sample from profiles where id = p), false) $$;

create or replace function _short(t text) returns text language sql immutable as $$
  select case when char_length(t) > 40 then left(t, 40) || '…' else t end $$;

create or replace function _when(t timestamptz) returns text language sql stable as $$
  select to_char(t at time zone 'Asia/Kolkata', 'Dy DD Mon, FMHH12:MI AM') $$;

create or replace function _ms(t timestamptz) returns bigint language sql immutable as $$
  select (extract(epoch from t) * 1000)::bigint $$;

create or replace function _ping(us uuid[]) returns void language sql as $$
  insert into pings (user_id, at)
  select distinct x, clock_timestamp() from unnest(us) x where x is not null
  on conflict (user_id) do update set at = excluded.at $$;

create or replace function _members(p_act uuid) returns uuid[] language sql stable as $$
  select coalesce(array_agg(user_id order by created_at), '{}') from requests where act = p_act and status = 'accepted' $$;

create or replace function _spots(p_act uuid) returns int language sql stable as $$
  select a.cap - (select count(*)::int from requests r where r.act = a.id and r.status = 'accepted')
  from activities a where a.id = p_act $$;

create or replace function _blocked(x uuid, y uuid) returns boolean language sql stable as $$
  select exists (select 1 from blocks where (blocker = x and blocked = y) or (blocker = y and blocked = x)) $$;

create or replace function _eligible(a activities, viewer uuid) returns boolean language sql stable as $$
  select (a.audience is null or exists (select 1 from profiles p where p.id = viewer and p.face and p.gender = any (a.audience)))
     and not _blocked(viewer, a.host)
     and not exists (select 1 from profiles h where h.id = a.host and h.suspended_at is not null) $$;

create or replace function _not_suspended(p uuid) returns void language plpgsql stable as $$
begin
  if exists (select 1 from profiles where id = p and suspended_at is not null) then
    raise exception 'Your account is suspended while we look into a report. Email admin@overhere.social if you think this is a mistake.';
  end if;
end $$;

create or replace function _note(p_user uuid, p_kind text, p_title text, p_tag text, p_tone text, p_act uuid,
                                 p_body text, p_flags text[] default '{}', p_key text default null)
returns void language plpgsql as $$
begin
  if p_user is null or _is_sample(p_user) then return; end if;
  insert into notifications (user_id, kind, title, tag, tone, act, body, flags, key)
  values (p_user, p_kind, left(p_title, 80), left(p_tag, 30), left(p_tone, 10), p_act, left(p_body, 400), p_flags, p_key)
  on conflict (user_id, key) do nothing;
  perform _ping(array[p_user]);
end $$;

create or replace function _sys(p_act uuid, p_body text) returns void language sql as $$
  insert into messages (act, sys, body) values (p_act, true, left(p_body, 500)) $$;

create or replace function _fill_up(p_act uuid) returns void language plpgsql as $$
declare a activities; r record;
begin
  select * into a from activities where id = p_act;
  update activities set status = 'full' where id = p_act;
  for r in select * from requests where act = p_act and status in ('pending', 'waitlist') loop
    update requests set status = 'rejected' where id = r.id;
    perform _note(r.user_id, 'req', 'Plan filled up', 'Closed', 'info', p_act,
      format('"%s" filled up before your request was answered. Take a look at other plans nearby.', _short(a.description)));
  end loop;
  perform _note(a.host, 'update', 'Activity full', 'Full', 'acc', p_act, format('Your activity "%s" is now full.', _short(a.description)));
end $$;

create or replace function _plan_end(a activities) returns timestamptz language sql immutable as $$
  select a.starts_at + make_interval(hours => a.duration_h) $$;

insert into app_meta (k, v) values ('attendance_since', now()) on conflict (k) do nothing;
create or replace function _attendance_since() returns timestamptz language sql stable as $$
  select coalesce((select v from app_meta where k = 'attendance_since'), now()) $$;

create or replace function _norm_words(t text) returns text language sql immutable as $$
  select ' ' || btrim(regexp_replace(regexp_replace(regexp_replace(
           translate(lower(coalesce(t, '')), '@40135$7!|', 'aaoiesstil'),
           '[^a-z]+', ' ', 'g'),
           '([a-z])\1{2,}', '\1', 'g'),
           '\m([a-z]) (?=[a-z]\M)', '\1', 'g')) || ' ' $$;

create or replace function _bad_word(t text) returns text language plpgsql stable as $$
declare n text := _norm_words(t); b record; w text;
begin
  for b in select term from blocked_terms loop
    w := btrim(_norm_words(rtrim(b.term, '*')));
    continue when w = '';
    if right(b.term, 1) = '*' then
      if n ~ (' ' || w) then return w; end if;
    elsif position(' ' || w || ' ' in n) > 0 then return w; end if;
  end loop;
  return null;
end $$;

create or replace function _check_words(t text) returns void language plpgsql stable as $$
declare w text := _bad_word(t);
begin
  if w is not null then
    raise exception '"%" isn''t allowed in a plan. Please reword it so it''s friendly for everyone.', w;
  end if;
end $$;

create or replace function _accept(p_req uuid) returns void language plpgsql as $$
declare r requests; a activities;
begin
  select * into r from requests where id = p_req for update;
  if not found or r.status <> 'pending' then return; end if;
  select * into a from activities where id = r.act for update;
  if _spots(a.id) <= 0 then return; end if;
  update requests set status = 'accepted' where id = p_req;
  if not exists (select 1 from messages where act = a.id) then perform _sys(a.id, 'Chat created'); end if;
  perform _sys(a.id, _name(r.user_id) || ' joined the chat');
  perform _note(r.user_id, 'req', 'Request Accepted 🎉', 'Accepted', 'ok', a.id,
    format('%s accepted your join request for "%s".', _name(a.host), _short(a.description)));
  if _spots(a.id) <= 0 and a.status = 'open' then perform _fill_up(a.id); end if;
  perform _ping(array[a.host] || _members(a.id));
end $$;

create or replace function _spot_opened(p_act uuid) returns void language plpgsql as $$
begin
  update activities a set status = 'open'
  where a.id = p_act and a.status = 'full' and a.starts_at > now() and _spots(p_act) > 0
    and not exists (select 1 from relist_prompts p where p.act = p_act and p.answer is null);
end $$;

create or replace function _exit(p_act uuid, p_user uuid, p_kind text, p_reason text, p_by uuid) returns void language plpgsql as $$
declare a activities; eid uuid; was_full boolean;
begin
  select * into a from activities where id = p_act for update;
  was_full := a.status = 'full';
  update requests set status = case when p_kind = 'removed' then 'removed' else 'left' end
  where act = p_act and user_id = p_user and status = 'accepted';
  insert into exit_events (act, user_id, kind, reason, by_user) values (p_act, p_user, p_kind, left(p_reason, 200), p_by)
  returning id into eid;
  if was_full and a.starts_at > now() then
    if _is_sample(a.host) then
      update activities set status = 'open' where id = p_act;
    else
      insert into relist_prompts (act, exit_id) values (p_act, eid);
      perform _note(a.host, 'update', 'Relist the spot?', 'Spot free', 'warn', p_act,
        format('A spot opened up in "%s", which was full. Open the plan to put the spot back up, or keep the group as it is.', _short(a.description)));
    end if;
  end if;
end $$;

create or replace function _chat_note(p_act uuid, p_from uuid, p_text text) returns void language plpgsql as $$
declare a activities; p uuid;
begin
  select * into a from activities where id = p_act;
  foreach p in array (array[a.host] || _members(p_act)) loop
    continue when p = p_from or _is_sample(p);
    continue when coalesce((select state -> 'muted' ->> p_act::text from profiles where id = p), '') = 'true';
    insert into notifications (user_id, kind, title, tag, tone, act, body, flags, key)
    values (p, 'update', left(format('New message in "%s"', _short(a.description)), 80), 'Chat', 'info', p_act,
            left(_name(p_from) || ': ' || p_text, 400), '{chat}', 'chat:' || p_act)
    on conflict (user_id, key) do update set body = excluded.body, title = excluded.title, read = false, created_at = now();
  end loop;
end $$;

create or replace function _t_next(hr int, mi int default 0) returns timestamptz language sql stable as $$
  select case when t < now() + interval '1 hour' then t + interval '1 day' else t end
  from (select (((now() at time zone 'Asia/Kolkata')::date + make_time(hr, mi, 0)) at time zone 'Asia/Kolkata') t) x $$;

create or replace function _t_at(d int, hr int, mi int default 0) returns timestamptz language sql stable as $$
  select ((((now() at time zone 'Asia/Kolkata')::date + d) + make_time(hr, mi, 0)) at time zone 'Asia/Kolkata') $$;

/* When someone last opened the app or the website (app_state), for "Plans this weekend", which only goes to people who
   haven't been on for 3 days. Before the first open after this was added, it counts from 'opens_since'. */
create table if not exists app_opens (
  user_id uuid primary key references profiles(id) on delete cascade,
  at      timestamptz not null default now()
);
alter table app_opens enable row level security;
revoke all on table app_opens from anon, authenticated;
insert into app_meta (k, v) values ('opens_since', now()) on conflict (k) do nothing;

/* "today at 9:30 PM", "tomorrow at 10:00 AM" or "Sat 05 Dec at 10:00 AM", India time */
create or replace function _day_at(t timestamptz) returns text language sql stable as $$
  select case (t at time zone 'Asia/Kolkata')::date - (now() at time zone 'Asia/Kolkata')::date
           when 0 then 'today' when 1 then 'tomorrow' else to_char(t at time zone 'Asia/Kolkata', 'Dy DD Mon') end
         || ' at ' || to_char(t at time zone 'Asia/Kolkata', 'FMHH12:MI AM') $$;

/* A notification with a key, once: unlike _note on its own, nothing happens at all (no ping, so no refresh on the
   person's phone) when they already have it. The timed ones below are checked every couple of minutes. */
create or replace function _note_once(p_user uuid, p_kind text, p_title text, p_tag text, p_tone text, p_act uuid,
                                      p_body text, p_flags text[], p_key text) returns void language plpgsql as $$
begin
  if exists (select 1 from notifications where user_id = p_user and key = p_key) then return; end if;
  perform _note(p_user, p_kind, p_title, p_tag, p_tone, p_act, p_body, p_flags, p_key);
end $$;

/* Notifications that are due at a time rather than when someone does something, sent from _housekeeping, which pg_cron
   runs every minute (below), so they arrive with the app closed. The first four used to be made only by an open app
   or website (lib/reminders.ts, tick() in app.js), which still make them too: they share the keys, so each one is
   only ever sent once. */
create or replace function _timed_notes() returns void language plpgsql as $$
declare a activities; x uuid; d text; r record; p record; sc int; nxt text; k text; n int;
begin
  /* plans you're hosting or going to: a day before, then 2 hours before */
  for a in select * from activities where starts_at > now() and starts_at <= now() + interval '24 hours' loop
    continue when _is_sample(a.host);
    d := _short(a.description);
    foreach x in array array[a.host] || _members(a.id) loop
      if a.starts_at <= now() + interval '2 hours' then
        perform _note_once(x, 'remind', 'Activity in 2 hours', 'Soon', 'warn', a.id,
          format('"%s" starts at %s.', d, to_char(a.starts_at at time zone 'Asia/Kolkata', 'FMHH12:MI AM')), '{}', 'remind2:' || a.id);
      elsif not exists (select 1 from notifications where user_id = x and key = 'remind2:' || a.id) then
        perform _note_once(x, 'remind', 'Coming up', 'Within 24h', 'warn', a.id,
          format('"%s" is %s, at %s.', d, _day_at(a.starts_at), split_part(a.venue, ',', 1)), '{}', 'remind24:' || a.id);
      end if;
    end loop;
  end loop;

  /* the safety check-in when a meetup with people in it starts, unless they already answered it in the app */
  for a in select * from activities where starts_at <= now() and starts_at > now() - interval '3 hours' loop
    continue when _is_sample(a.host) or cardinality(_members(a.id)) = 0;
    foreach x in array array[a.host] || _members(a.id) loop
      continue when (select state -> 'actf' -> a.id::text ->> 'arrive' from profiles where id = x) is not null;
      perform _note_once(x, 'remind', 'Arrived safely?', 'Check in', 'warn', a.id,
        format('"%s" is starting. Tap to confirm you arrived safely.', _short(a.description)), '{safe}', 'arrive:' || a.id);
    end loop;
  end loop;
  /* ...and a nudge 30 minutes later if they haven't said they're OK */
  for r in select n.user_id, n.act, ac.description, pr.state from notifications n
           join activities ac on ac.id = n.act join profiles pr on pr.id = n.user_id
           where n.key = 'arrive:' || n.act and n.created_at <= now() - interval '30 minutes' and n.created_at > now() - interval '3 hours' loop
    continue when coalesce(r.state -> 'actf' -> r.act::text ->> 'arrive', '') = 'ok';
    perform _note_once(r.user_id, 'remind', 'No reply yet', 'Safety', 'bad', r.act,
      format('You haven''t confirmed you''re OK at "%s". Tap to answer or alert %s.', _short(r.description),
             coalesce(nullif(trim(r.state -> 'trusted' ->> 'name'), ''), 'your trusted contact')), '{safe}', 'arrivenag:' || r.act);
  end loop;

  /* to the host: a request that's had no answer for 12 hours, or for 30 minutes when the plan is less than 3 hours away */
  for r in select q.id, q.user_id, ac.id act, ac.host, ac.description from requests q join activities ac on ac.id = q.act
           where q.status = 'pending' and ac.starts_at > now()
             and (q.created_at <= now() - interval '12 hours'
                  or (ac.starts_at <= now() + interval '3 hours' and q.created_at <= now() - interval '30 minutes')) loop
    continue when _is_sample(r.host);
    perform _note_once(r.host, 'req', 'Still waiting for an answer', 'Pending', 'warn', r.act,
      format('%s is still waiting to hear about "%s". Accept or decline so they can make plans.', _name(r.user_id), _short(r.description)),
      '{}', 'reqwait:' || r.id);
  end loop;

  /* to the host: a plan that starts within a day and nobody has joined (not one posted in the last 6 hours) */
  for a in select * from activities where status = 'open' and starts_at > now() + interval '2 hours'
           and starts_at <= now() + interval '24 hours' and created_at <= now() - interval '6 hours' loop
    continue when _is_sample(a.host) or cardinality(_members(a.id)) > 0;
    perform _note_once(a.host, 'update', 'No one has joined yet', 'Share it', 'info', a.id,
      format('"%s" is %s and nobody has joined yet. Share it with friends or a group to find company.', _short(a.description), _day_at(a.starts_at)),
      '{}', 'empty:' || a.id);
  end loop;

  /* Finish your profile: a day after signing up, and again on day 3, while the score (lib/signup.ts progressItems, the
     same as the app's Profile) is under 100. It names the most useful thing left: the face check first. */
  for p in select pr.id, pr.job, pr.bio, pr.photo, pr.photo2, pr.face, u.created_at joined, u.phone_confirmed_at, u.email_confirmed_at
           from profiles pr join auth.users u on u.id = pr.id
           where pr.onboarded and not pr.is_sample and pr.suspended_at is null
             and u.created_at <= now() - interval '1 day' and u.created_at > now() - interval '4 days' loop
    sc := 40 + case when p.phone_confirmed_at is not null then 10 else 0 end + case when p.email_confirmed_at is not null then 10 else 0 end
         + case when trim(coalesce(p.job, '')) <> '' then 5 else 0 end + case when trim(coalesce(p.bio, '')) <> '' then 5 else 0 end
         + case when p.photo is not null and p.photo2 is not null then 15 else 0 end + case when p.face then 15 else 0 end;
    continue when sc >= 100;
    k := case when p.joined > now() - interval '3 days' then 'profile:1' else 'profile:3' end;
    nxt := case when not p.face then 'do the face check (+15%). You need it to post plans and ask to join'
                when p.photo is null or p.photo2 is null then 'add two photos (+15%). Hosts are likelier to say yes when they can see you'
                when p.phone_confirmed_at is null then 'add your phone number (+10%)'
                when p.email_confirmed_at is null then 'add your email (+10%)'
                when trim(coalesce(p.bio, '')) = '' then 'write a line about yourself (+5%)'
                else 'add what you do (+5%)' end;
    perform _note_once(p.id, 'update', 'Finish your profile', 'Profile', 'info', null,
      format('Your profile is %s%% done. Next: %s.', sc, nxt), '{}', k);
  end loop;

  /* Plans this weekend: Thursday evening (6-9 pm India time), to people who haven't opened Overhere for 3 days, when
     at least 2 plans near them are on from Friday evening to Sunday night. */
  if extract(isodow from now() at time zone 'Asia/Kolkata') = 4 and extract(hour from now() at time zone 'Asia/Kolkata') between 18 and 20 then
    k := 'weekend:' || to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD');
    for p in select pr.id, pr.lat, pr.lng, pr.hood from profiles pr left join app_opens o on o.user_id = pr.id
             where pr.onboarded and not pr.is_sample and pr.suspended_at is null
               and coalesce(o.at, (select v from app_meta where app_meta.k = 'opens_since')) < now() - interval '3 days'
               and not exists (select 1 from notifications nn where nn.user_id = pr.id and nn.key = k) loop
      select count(*) into n from activities ac
      where ac.status = 'open' and ac.host <> p.id and ac.starts_at >= _t_at(1, 17) and ac.starts_at < _t_at(4, 0)
        and _eligible(ac, p.id) and _near(ac, p.lat, p.lng);
      continue when n < 2;
      perform _note_once(p.id, 'update', 'Plans this weekend', 'This weekend', 'acc', null,
        format('%s plans near %s this weekend. Take a look and ask to join one.', n, split_part(p.hood, ',', 1)), '{}', k);
    end loop;
  end if;
end $$;
revoke all on function _timed_notes() from public, anon, authenticated;

/* New plan from someone you follow, as soon as it's posted: to followers who could see it (near them, their audience,
   no block). The app and website made this one only while open (checkNewPlans); same key, so it's sent once. */
create or replace function _follow_note() returns trigger language plpgsql security definer set search_path = public as $$
declare f record;
begin
  if _is_sample(new.host) or new.starts_at <= now() then return null; end if;
  for f in select pr.id, pr.lat, pr.lng from profiles pr
           where pr.state -> 'following' ? new.host::text and pr.id <> new.host and pr.suspended_at is null loop
    continue when not _eligible(new, f.id) or not _near(new, f.lat, f.lng);
    perform _note_once(f.id, 'update', 'New plan from someone you follow', 'Following', 'info', new.id,
      format('%s posted "%s" for %s.', _name(new.host), _short(new.description), _day_at(new.starts_at)), '{}', 'follow:' || new.id);
  end loop;
  return null;
exception when others then
  return null;
end $$;
drop trigger if exists activities_follow on activities;
create trigger activities_follow after insert on activities for each row execute function _follow_note();
revoke all on function _follow_note() from public, anon, authenticated;

create or replace function _housekeeping() returns void language plpgsql as $$
declare a activities; nid uuid; nxt timestamptz; step interval; n_step int; n_rem int;
begin
  if not pg_try_advisory_xact_lock(4242) then return; end if;
  if exists (select 1 from app_meta where k = 'housekeeping' and v > now() - interval '2 minutes') then return; end if;
  insert into app_meta (k, v) values ('housekeeping', now()) on conflict (k) do update set v = excluded.v;

  for a in select * from activities where repeat is not null and next_id is null and sample_period is null and starts_at <= now() loop
    step := case a.repeat when 'monthly' then interval '1 month' when 'biweekly' then interval '14 days' else interval '7 days' end;
    n_step := greatest(1, floor(extract(epoch from now() - a.starts_at) / extract(epoch from step))::int - 1);
    loop nxt := a.starts_at + step * n_step; exit when nxt > now(); n_step := n_step + 1; end loop;
    insert into activities (host, cat, description, cap, starts_at, audience, venue, cost, total, hood, lat, lng, repeat, duration_h, tpl)
    values (a.host, a.cat, a.description, a.cap, nxt, a.audience, a.venue, a.cost, a.total, a.hood, a.lat, a.lng, a.repeat, a.duration_h, a.tpl)
    returning id into nid;
    update activities set next_id = nid where id = a.id;
    perform _note(a.host, 'update', 'Repeat posted', case a.repeat when 'monthly' then 'Every month' when 'biweekly' then 'Every 2 weeks' else 'Every week' end, 'info', nid,
      format('The next "%s" is posted for %s.', _short(a.description), _when(nxt)));
  end loop;

  for a in select * from activities where sample_period is not null and starts_at <= now() loop
    nxt := a.starts_at + a.sample_period * (floor(extract(epoch from now() - a.starts_at) / extract(epoch from a.sample_period)) + 1);
    if exists (select 1 from requests r join profiles p on p.id = r.user_id where r.act = a.id and not p.is_sample) then
      insert into activities (host, cat, description, cap, starts_at, audience, venue, cost, total, hood, lat, lng, repeat, sample_period, duration_h)
      values (a.host, a.cat, a.description, a.cap, nxt, a.audience, a.venue, a.cost, a.total, a.hood, a.lat, a.lng, a.repeat, a.sample_period, a.duration_h)
      returning id into nid;
      insert into requests (act, user_id, status, created_at)
      select nid, r.user_id, 'accepted', r.created_at from requests r join profiles p on p.id = r.user_id
      where r.act = a.id and p.is_sample and r.status = 'accepted';
      if exists (select 1 from requests where act = nid) then perform _seed_chat(nid); end if;
      update activities set status = case when _spots(nid) <= 0 then 'full' else 'open' end where id = nid;
      update activities set sample_period = null, repeat = null where id = a.id;
    else
      update activities set starts_at = nxt where id = a.id;
    end if;
  end loop;

  for a in select x.* from activities x
           where x.starts_at > now() - interval '32 days' and x.starts_at <= now()
             and _plan_end(x) <= now() and _plan_end(x) >= _attendance_since() and not _is_sample(x.host)
             and exists (select 1 from requests r where r.act = x.id and r.status = 'accepted')
             and not exists (select 1 from ratings g where g.act = x.id and g.rater = x.host) loop
    n_rem := least(3, floor(extract(epoch from now() - _plan_end(a)) / 86400)::int);
    perform _note(a.host, 'remind', case n_rem when 0 then 'How did it go?' else 'Reminder: record attendance' end, 'Check in', 'warn', a.id,
      format(case n_rem when 0 then '"%s" has ended. Rate it and mark who showed up.'
                    else '"%s" still needs your rating and attendance. Everyone''s reliability record waits for it.' end, _short(a.description)),
      '{check}', 'close:' || a.id || ':' || n_rem);
  end loop;

  perform _timed_notes();

  /* A face check lasts 6 months (_face_valid). After that it's off until the person does it again (against the same
     two photos), and they're told why. */
  for nid in update profiles set face = false
             where face and not is_sample and face_at < now() - _face_valid() returning id loop
    perform _note(nid, 'update', 'Please redo your face check', 'Face check', 'warn', null,
      'Face checks last 6 months, and yours has run out. Do it again to keep posting plans and asking to join.');
  end loop;

  delete from auth.users x where x.created_at < now() - interval '7 days'
    and not exists (select 1 from profiles p where p.id = x.id)
    and not exists (select 1 from profile_presets pp where pp.email = lower(coalesce(x.email, '')));
end $$;

/* _housekeeping runs every minute from pg_cron (Supabase's scheduler), so plan reminders, the safety check-in and the
   rest go out on time with every app closed. It still also runs when someone opens the app (app_state); either way it
   does its work at most every 2 minutes. Skipped where pg_cron isn't installed (the PGlite tests). */
do $cron$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('overhere-housekeeping', '* * * * *', 'select public._housekeeping()');
  end if;
end $cron$;

create or replace function _seed_chat(p_act uuid) returns void language plpgsql as $$
declare a activities; other uuid;
begin
  select * into a from activities where id = p_act;
  other := coalesce((_members(p_act))[1], a.host);
  insert into messages (act, sender, sys, body, created_at) values
    (p_act, null,    true,  'Chat created',                                now() - interval '2 hours'),
    (p_act, null,    true,  'Sample plan: these messages are examples, and nobody will actually be there.', now() - interval '2 hours'),
    (p_act, a.host,  false, 'Hi! This is how a group chat looks.',         now() - interval '1 hour'),
    (p_act, other,   false, 'You can make polls and share plans here.',    now() - interval '50 minutes');
end $$;

create or replace function _simulated(p_kind text) returns boolean language sql stable as $$
  select coalesce((select v from app_config where k = case p_kind when 'face' then 'face_check' else 'id_check' end), 'simulated') = 'simulated' $$;

create or replace function _modes() returns jsonb language sql stable as $$
  select jsonb_build_object('face', case when _simulated('face') then 'simulated' else 'live' end,
                            'kyc',  case when _simulated('kyc')  then 'simulated' else 'live' end) $$;

create or replace function _may_prefill() returns boolean language sql stable as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'provider', '') = 'google'
      or (coalesce((select v from app_config where k = 'prefill_email_signups'), 'off') = 'on'
          and exists (select 1 from auth.users where id = auth.uid() and email_confirmed_at is not null)) $$;

create or replace function _verify_max() returns int language sql immutable as $$ select 5 $$;

create or replace function _verify_block() returns interval language sql immutable as $$ select interval '24 hours' $$;
/* how long a passed face check counts for */
create or replace function _face_valid() returns interval language sql immutable as $$ select interval '6 months' $$;

/* The first time someone uses up their tries (since their last pass or review decision) the check waits this long,
   quietly: no team email, not in the review queue, and the app is never told how long (it says "a few hours").
   The next time, it's the 24-hour pause with a review (_verify_block). */
create or replace function _verify_wait() returns interval language sql immutable as $$ select interval '1 hour' $$;

create or replace function _verify_state(p_user uuid) returns jsonb language sql volatile as $$
  select jsonb_object_agg(k, jsonb_build_object(
    'fails', (select count(*) from verifications v where v.user_id = p_user and v.kind = k and v.status = 'failed' and v.seq > b.reset),
    'attempts', (select count(*) from verifications v where v.user_id = p_user and v.kind = k
                 and (v.status = 'started' or (v.status = 'failed' and v.provider = 'simulated')) and v.seq > b.reset),
    'max', _verify_max(),
    'review', coalesce(b.paused_at > now() - _verify_block(), false),
    'until', case when b.paused_at > now() - _verify_block() then _ms(b.paused_at + _verify_block()) end,
    'pending', b.paused_at is not null,
    'wait', coalesce(c.wait_at > now() - _verify_wait() and b.paused_at is null, false),   -- no end time, on purpose
    'waited', c.wait_at is not null))
  from unnest(array['face','kyc']) k
  cross join lateral (select coalesce(max(w.seq) filter (where w.status in ('passed','approved','rejected')), 0) dec
                      from verifications w where w.user_id = p_user and w.kind = k) d
  cross join lateral (select max(w.created_at) wait_at, max(w.seq) wait_seq
                      from verifications w where w.user_id = p_user and w.kind = k and w.status = 'cooldown' and w.seq > d.dec) c
  cross join lateral (select greatest(d.dec, coalesce(c.wait_seq, 0), coalesce(max(w.seq), 0)) reset, max(w.created_at) paused_at
                      from verifications w where w.user_id = p_user and w.kind = k and w.status = 'review' and w.seq > d.dec) b $$;

create or replace function _verify_to_review(p_user uuid, p_kind text, p_provider text) returns void language plpgsql as $$
begin
  if (_verify_state(p_user) -> p_kind ->> 'review')::boolean then return; end if;
  insert into verifications (user_id, kind, status, provider) values (p_user, p_kind, 'review', left(p_provider, 30));
  perform _note(p_user, 'update', 'Check paused for 24 hours', case when p_kind = 'face' then 'Face check' else 'ID check' end, 'warn', null,
    format('That was %s tries, so the check is paused until %s. A person on our team will also look at it by hand, and we will '
           || 'send you a notification if they approve it. To have it sorted sooner, email %s.',
           _verify_max(), _when(now() + _verify_block()), 'admin@overhere.social'));
  perform _ping(array[p_user]);
end $$;

/* Out of tries: the quiet wait the first time, the 24-hour pause and review after that. Returns 'wait' or 'review'. */
create or replace function _verify_pause(p_user uuid, p_kind text, p_provider text) returns text language plpgsql as $$
declare vs jsonb := _verify_state(p_user) -> p_kind;
begin
  if (vs ->> 'review')::boolean then return 'review'; end if;
  if (vs ->> 'wait')::boolean then return 'wait'; end if;
  if not (vs ->> 'waited')::boolean then
    insert into verifications (user_id, kind, status, provider) values (p_user, p_kind, 'cooldown', left(p_provider, 30));
    perform _ping(array[p_user]);
    return 'wait';
  end if;
  perform _verify_to_review(p_user, p_kind, p_provider);
  return 'review';
end $$;

create or replace function _verify_record(p_user uuid, p_kind text, p_passed boolean, p_provider text, p_session text,
                                          p_score numeric, p_detail jsonb) returns text language plpgsql as $$
declare st text;
begin
  if (_verify_state(p_user) -> p_kind ->> 'review')::boolean then return 'review'; end if;
  if (_verify_state(p_user) -> p_kind ->> 'wait')::boolean then return 'wait'; end if;
  st := case when p_passed then 'passed' else 'failed' end;
  insert into verifications (user_id, kind, status, provider, session_id, score, detail)
  values (p_user, p_kind, st, p_provider, p_session, p_score, coalesce(p_detail, '{}'));
  if p_passed then
    if p_kind = 'face' then update profiles set face = true, face_at = now() where id = p_user;
    else update profiles set kyc = true where id = p_user; end if;
  elsif (_verify_state(p_user) -> p_kind ->> 'attempts')::int >= _verify_max() then
    st := _verify_pause(p_user, p_kind, p_provider);   -- 'wait' (first time) or 'review'
  end if;
  perform _ping(array[p_user]);
  return st;
end $$;

drop function if exists verify_simulated(text, boolean);
create or replace function verify_simulated(p_kind text, p_pass boolean default true, p_consent boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u uuid := _uid(); st text;
begin
  if p_kind not in ('face', 'kyc') then raise exception 'Unknown check'; end if;
  if not _simulated(p_kind) then raise exception 'This check is live now. Please use the real check.'; end if;
  if not coalesce(p_consent, false) then raise exception 'Please tick the box to agree first'; end if;
  if not exists (select 1 from profiles where id = u) then raise exception 'Finish your profile first'; end if;
  if p_kind = 'face' and exists (select 1 from profiles where id = u and (photo is null or photo2 is null)) then
    raise exception 'Add two photos of your face first';
  end if;
  if (select count(*) from verifications where user_id = u and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'Too many attempts. Please try again in an hour.';
  end if;
  st := _verify_record(u, p_kind, coalesce(p_pass, true), 'simulated', null, null, jsonb_build_object('consent', true));
  return jsonb_build_object('status', st, 'verify', _verify_state(u));
end $$;

drop function if exists set_photo(text);
create or replace function set_photo(p_path text, p_slot int default 1) returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := _uid(); old text; old2 text; was_face boolean;
begin
  if p_slot not in (1, 2) then raise exception 'Unknown photo'; end if;
  if p_path is not null and (p_path !~ ('^' || u::text || '/[0-9a-z]{16}\.jpg$')
                             or not exists (select 1 from storage.objects where bucket_id = 'avatars' and name = p_path)) then
    raise exception 'Upload the photo again, then save it';
  end if;
  select photo, photo2, face into old, old2, was_face from profiles where id = u for update;
  if not found then raise exception 'Finish your profile first'; end if;
  if p_slot = 1 then
    if old is not distinct from p_path then return jsonb_build_object('old', null, 'old2', null, 'face_reset', false); end if;
    if p_path is null then update profiles set photo = null, photo2 = null, face = false where id = u;
    else update profiles set photo = p_path, face = false where id = u; old2 := null; end if;
  else
    if old2 is not distinct from p_path then return jsonb_build_object('old', null, 'old2', null, 'face_reset', false); end if;
    if p_path is not null and old is null then raise exception 'Add your first photo before the second one'; end if;
    update profiles set photo2 = p_path, face = false where id = u;
    old := null;
  end if;
  perform _ping(array[u]);
  return jsonb_build_object('old', old, 'old2', old2, 'face_reset', was_face);
end $$;

drop function if exists verify_precheck_service(uuid, text);
create or replace function verify_precheck_service(p_user uuid, p_kind text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare vs jsonb;
begin
  if p_kind not in ('face', 'kyc') then raise exception 'Unknown check'; end if;
  if _simulated(p_kind) then raise exception 'This check is set to simulated in app_config'; end if;
  if not exists (select 1 from profiles where id = p_user) then raise exception 'Finish your profile first'; end if;
  if p_kind = 'face' and exists (select 1 from profiles where id = p_user and (photo is null or photo2 is null)) then
    raise exception 'Add two photos of your face first';
  end if;
  vs := _verify_state(p_user);
  if not (vs -> p_kind ->> 'review')::boolean and not (vs -> p_kind ->> 'wait')::boolean
     and (vs -> p_kind ->> 'attempts')::int >= _verify_max() then
    perform _verify_pause(p_user, p_kind, 'limit');
    vs := _verify_state(p_user);
  end if;
  if (vs -> p_kind ->> 'review')::boolean then return jsonb_build_object('status', 'review', 'verify', vs); end if;
  if (vs -> p_kind ->> 'wait')::boolean then return jsonb_build_object('status', 'wait', 'verify', vs); end if;
  if (select count(*) from verifications where user_id = p_user and status = 'started' and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Too many attempts. Please try again in an hour.';
  end if;
  return jsonb_build_object('status', 'ok');
end $$;

create or replace function verify_start_service(p_user uuid, p_kind text, p_provider text, p_session text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('verify:' || p_user::text));
  if (verify_precheck_service(p_user, p_kind) ->> 'status') <> 'ok'
     or (_verify_state(p_user) -> p_kind ->> 'attempts')::int >= _verify_max() then
    raise exception 'Waiting for review';
  end if;
  insert into verifications (user_id, kind, status, provider, session_id, detail)
  values (p_user, p_kind, 'started', left(p_provider, 30), left(p_session, 200), jsonb_build_object('consent', true));
end $$;

create or replace function verify_finish_service(p_user uuid, p_kind text, p_session text, p_passed boolean, p_score numeric, p_detail jsonb)
returns text language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from verifications where user_id = p_user and kind = p_kind and session_id = p_session
                 and status = 'started' and created_at > now() - interval '30 minutes') then
    raise exception 'Unknown or expired check';
  end if;
  if exists (select 1 from verifications where session_id = p_session and status <> 'started') then
    raise exception 'This check was already used';
  end if;
  return _verify_record(p_user, p_kind, p_passed, (select provider from verifications where session_id = p_session and status = 'started' limit 1),
                        p_session, p_score, p_detail);
end $$;

create or replace function _km(lat1 float8, lng1 float8, lat2 float8, lng2 float8) returns float8 language sql immutable as $$
  select 12742 * asin(least(1, sqrt(power(sin(radians(lat2 - lat1) / 2), 2)
                                    + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))) $$;

create or replace function _near(a activities, h_lat float8, h_lng float8) returns boolean language sql immutable as $$
  select _km(coalesce(h_lat, 30.74), coalesce(h_lng, 76.78), coalesce(a.lat, 30.74), coalesce(a.lng, 76.78)) <= 50 $$;

create or replace function _cities() returns table (k text, name text, lat float8, lng float8) language sql immutable as $$
  values ('chd', 'Chandigarh', 30.7333::float8, 76.7794::float8), ('del', 'Delhi NCR', 28.6139, 77.2090),
         ('mum', 'Mumbai', 19.0760, 72.8777), ('pun', 'Pune', 18.5204, 73.8567), ('blr', 'Bengaluru', 12.9716, 77.5946),
         ('hyd', 'Hyderabad', 17.3850, 78.4867), ('chn', 'Chennai', 13.0827, 80.2707), ('amd', 'Ahmedabad', 23.0225, 72.5714) $$;

/* Ready plans ("Pre-made activity cards", 16 Dec 2026): ideas anyone can host, never fake meetups. Nobody is going
   until someone posts one. Swipe and Discover show them as "Ready to host" cards with two answers: "I'd join"
   (want_template, counted for people nearby) and "Host it" (the post form, filled in from the card). A plan posted
   from one remembers it (activities.tpl), and the people near it who said they'd join hear about it (_tpl_note).
   The list lives here: the insert adds new ones and updates the rest on every run. To retire one, set active false
   (plans and "I'd join"s point at it, so it's never deleted). */
create table if not exists templates (
  id     text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  cat    text not null check (cat in ('fitness','movies','theatre','comedy','concerts','hangout','cafe','adventure','outdoor',
                                      'errands','work','selfcare','nightlife')),
  title  text not null check (char_length(title) between 1 and 160),
  venue  text not null check (char_length(venue) between 1 and 120),    -- the kind of place; the host picks the real one
  dur    int  not null check (dur between 1 and 24),
  cap    int  not null check (cap between 2 and 10),
  cost   text not null check (cost in ('split','own','host')),
  aud    text[] check (aud is null or (cardinality(aud) between 1 and 3 and aud <@ array['Woman','Man','Non-binary'])),
  hour   int  not null default 19 check (hour between 0 and 23),       -- when it usually starts, for the post form
  sort   int  not null default 0,
  active boolean not null default true
);
/* "I'd join if someone hosts this". Taking it back sets off_at rather than deleting the row. */
create table if not exists template_wants (
  tpl        text not null references templates(id),
  user_id    uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  off_at     timestamptz,
  primary key (tpl, user_id)
);
alter table activities add column if not exists tpl text;   -- the ready plan it was posted from, if any
alter table templates enable row level security;
alter table template_wants enable row level security;
revoke all on table templates, template_wants from anon, authenticated;

insert into templates (id, cat, title, venue, dur, cap, cost, hour, sort) values
  ('walk-and-chai',      'hangout',   'Morning walk and a chai',                     'Local dhaba',                   1, 3, 'split',  7, 1),
  ('midday-movie',       'movies',    'Let''s catch a midday movie',                 'Local multiplex',               3, 4, 'split', 13, 2),
  ('coffee-spreadsheets','work',      'Evening filter coffee and the spreadsheets',  'Local café or coworking space', 2, 4, 'own',   18, 3),
  ('karaoke',            'nightlife', 'Karaoke but none of us are singers',          'Local pub',                     2, 5, 'split', 21, 4),
  ('weekly-groceries',   'errands',   'Groceries for the week',                      'Local supermart',               1, 4, 'own',   11, 5)
on conflict (id) do update set cat = excluded.cat, title = excluded.title, venue = excluded.venue, dur = excluded.dur,
  cap = excluded.cap, cost = excluded.cost, aud = excluded.aud, hour = excluded.hour, sort = excluded.sort;

create or replace function want_template(p_tpl text, p_on boolean) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := _uid();
begin
  perform _not_suspended(u);
  if not exists (select 1 from profiles where id = u) then raise exception 'Finish your profile first'; end if;
  if not exists (select 1 from templates where id = p_tpl and active) then raise exception 'That ready plan isn''t available any more'; end if;
  if p_on then
    insert into template_wants (tpl, user_id) values (p_tpl, u)
    on conflict (tpl, user_id) do update set off_at = null, created_at = case when template_wants.off_at is null then template_wants.created_at else now() end;
  else
    update template_wants set off_at = now() where tpl = p_tpl and user_id = u and off_at is null;
  end if;
end $$;

/* Someone posted a ready plan: tell the people near it who said they'd join (and can join it), once per plan. Someone who
   follows the host already had "New plan from someone you follow" (_follow_note runs first), so they don't get two. */
create or replace function _tpl_note() returns trigger language plpgsql security definer set search_path = public as $$
declare f record;
begin
  if new.tpl is null or _is_sample(new.host) or new.starts_at <= now() then return null; end if;
  for f in select pr.id, pr.lat, pr.lng from template_wants w join profiles pr on pr.id = w.user_id
           where w.tpl = new.tpl and w.off_at is null and pr.id <> new.host and pr.suspended_at is null loop
    continue when not _eligible(new, f.id) or not _near(new, f.lat, f.lng)
               or exists (select 1 from notifications n where n.user_id = f.id and n.key = 'follow:' || new.id);
    perform _note_once(f.id, 'update', 'Someone''s hosting a plan you wanted', 'Ready plan', 'acc', new.id,
      format('%s is hosting "%s" for %s. You said you''d join, so ask for a spot.', _name(new.host), _short(new.description),
             _day_at(new.starts_at)), '{}', 'tpl:' || new.id);
  end loop;
  return null;
exception when others then
  return null;
end $$;
drop trigger if exists activities_tpl on activities;
create trigger activities_tpl after insert on activities for each row execute function _tpl_note();
revoke all on function _tpl_note() from public, anon, authenticated;

drop function if exists app_state();
drop function if exists app_state(uuid);
create or replace function app_state(p_act uuid default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  u uuid := _uid();
  em text := lower(coalesce(auth.jwt() ->> 'email', ''));
  prof profiles; pre jsonb; draft jsonb;
  act_ids uuid[]; chat_ids uuid[]; pids uuid[];
  j_acts jsonb; j_people jsonb; j_reqs jsonb; j_msgs jsonb; j_notes jsonb; j_rat jsonb; j_rep jsonb; j_blk jsonb; j_due jsonb; j_tpls jsonb; n_locked int;
  pick text; v_city text; v_auto boolean := false; v_lat float8; v_lng float8;
begin
  perform _housekeeping();
  /* when you last opened Overhere (app_opens), written at most every 10 minutes */
  insert into app_opens (user_id, at) select u, now() where exists (select 1 from profiles where id = u)
  on conflict (user_id) do update set at = excluded.at where app_opens.at < now() - interval '10 minutes';

  select * into prof from profiles where id = u;
  if not found then
    select data into pre from profile_presets where email = em;
    if pre is not null then
      insert into profiles (id, email, name, dob, gender, hood, lat, lng, job, bio, ints, avail, emo, face, kyc, onboarded, trust_met, trust_shows, hist, face_at)
      values (u, em, pre->>'name', (pre->>'dob')::date, pre->>'gender', pre->>'hood', (pre->>'lat')::float8, (pre->>'lng')::float8,
              coalesce(pre->>'job', ''), coalesce(pre->>'bio', ''),
              array(select jsonb_array_elements_text(coalesce(pre->'ints', '[]'))), array(select jsonb_array_elements_text(coalesce(pre->'avail', '[]'))),
              coalesce(pre->>'emo', ''), _simulated('face'), _simulated('kyc') and coalesce((pre->>'kyc')::boolean, true), _simulated('face'),
              coalesce((pre->>'met')::int, 0), coalesce((pre->>'shows')::int, 0), coalesce(pre->'hist', '[]'),
              case when _simulated('face') then now() end)
      returning * into prof;
    else
      if _may_prefill() then
        select jsonb_build_object('name', name, 'dob', dob, 'gender', gender,
                 'hood', case neighborhood when 'Central Market' then 'Sector 17, Chandigarh' when 'Lakeside' then 'Sector 7, Chandigarh'
                                           when 'Old Quarter' then 'Sector 22, Chandigarh' else neighborhood end,
                 'ints', interests, 'avail', availability)
        into draft from participants where lower(email) = em order by created_at desc limit 1;
      end if;
      return jsonb_build_object('me', u, 'email', em, 'profile', null, 'draft', draft, 'now', _ms(now()),
                                'verify', _verify_state(u), 'mode', _modes());
    end if;
  end if;

  pick := prof.state ->> 'city';
  select c.k, c.lat, c.lng into v_city, v_lat, v_lng from _cities() c where c.k = pick;
  if v_city is null and pick is distinct from 'home'
     and not exists (select 1 from _cities() c where _km(coalesce(prof.lat, 30.74), coalesce(prof.lng, 76.78), c.lat, c.lng) <= 50) then
    select c.k, c.lat, c.lng into v_city, v_lat, v_lng from _cities() c
    order by _km(coalesce(prof.lat, 30.74), coalesce(prof.lng, 76.78), c.lat, c.lng) limit 1;
    v_auto := true;
  end if;

  select coalesce(array_agg(a.id), '{}') into act_ids from activities a
  where (a.starts_at > now() and a.host <> u and _eligible(a, u)
         and (_near(a, prof.lat, prof.lng) or (v_city is not null and _near(a, v_lat, v_lng)) or a.id = p_act))
     or ((a.host = u or exists (select 1 from requests r where r.act = a.id and r.user_id = u)) and a.starts_at > now() - interval '90 days');

  select coalesce(array_agg(a.id), '{}') into chat_ids from activities a
  where a.id = any (act_ids)
    and (a.host = u or exists (select 1 from requests r where r.act = a.id and r.user_id = u and r.status = 'accepted'));

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id, 'host', a.host, 'cat', a.cat, 'desc', a.description, 'cap', a.cap, 'when', _ms(a.starts_at),
      'aud', a.audience, 'venue', a.venue, 'cost', a.cost, 'total', a.total, 'hood', a.hood, 'lat', a.lat, 'lng', a.lng, 'repeat', a.repeat,
      'status', a.status, 'created', _ms(a.created_at), 'mcount', cardinality(m.ms), 'dur', a.duration_h, 'tpl', a.tpl,
      'relist', case when a.host = u then (select count(*) from relist_prompts p where p.act = a.id and p.answer is null) else 0 end,
      'att_done', exists (select 1 from ratings g where g.act = a.id and g.rater = a.host),
      'my_att', (select t.status from attendance t where t.act = a.id and t.user_id = u),
      'my_reply', exists (select 1 from attendance t where t.act = a.id and t.user_id = u and t.replied_at is not null),
      'members', case when a.id = any (chat_ids) then to_jsonb(m.ms) else '[]'::jsonb end,
      'wl', (select count(*) from requests r where r.act = a.id and r.status = 'waitlist'),
      'mypos', (select w.pos from (select r.user_id, row_number() over (order by r.created_at) pos
                                    from requests r where r.act = a.id and r.status = 'waitlist') w where w.user_id = u))
    ), '[]')
  into j_acts from activities a cross join lateral (select _members(a.id) ms) m where a.id = any (act_ids);

  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'act', r.act, 'user', r.user_id, 'note', r.note, 'status', r.status, 'at', _ms(r.created_at))), '[]')
  into j_reqs from requests r join activities a on a.id = r.act
  where a.id = any (act_ids) and (r.user_id = u or a.host = u);

  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'act', m.act, 'from', m.sender, 'sys', m.sys, 'text', m.body, 'at', _ms(m.created_at), 'poll', m.poll,
      'votes', case when m.poll is null then null else
        (select coalesce(jsonb_agg(jsonb_build_object('u', v.user_id, 'o', v.opt)), '[]') from poll_votes v where v.msg = m.id) end)
    order by m.id), '[]')
  into j_msgs from messages m where m.act = any (chat_ids);

  select array(select distinct x from (
      select a.host x from activities a where a.id = any (act_ids)
      union all select unnest(_members(a.id)) from activities a where a.id = any (chat_ids)
      union all select r.user_id from requests r join activities a on a.id = r.act where a.host = u and a.id = any (act_ids)
      union all select m.sender from messages m where m.act = any (chat_ids)
      union all select blocked from blocks where blocker = u
      union all select (f.v)::uuid from jsonb_array_elements_text(coalesce(prof.state -> 'following', '[]')) f(v)
        where f.v ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          and exists (select 1 from activities a where a.host = (f.v)::uuid and _eligible(a, u)
                      and (_near(a, prof.lat, prof.lng) or (v_city is not null and _near(a, v_lat, v_lng))))
      union all select u) s where x is not null)
  into pids;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'name', p.name, 'gender', p.gender, 'age', date_part('year', age(p.dob))::int, 'job', p.job, 'bio', p.bio,
      'emo', p.emo, 'photo', p.photo, 'photo2', p.photo2, 'kyc', p.kyc, 'face', p.face, 'sample', p.is_sample, 'ints', p.ints, 'avail', p.avail, 'hist', p.hist,
      'met', p.trust_met + coalesce(t.met, 0), 'shows', p.trust_shows + coalesce(t.shows, 0),
      'noshows', greatest(p.trust_met - p.trust_shows, 0) + coalesce(t.noshows, 0))), '[]')
  into j_people from profiles p
  left join lateral (
    select (select count(*)::int from requests r join activities x on x.id = r.act
             where r.user_id = p.id and r.status = 'accepted' and _plan_end(x) <= now())
         + (select count(*)::int from activities x where x.host = p.id and _plan_end(x) <= now()
             and exists (select 1 from requests r where r.act = x.id and r.status = 'accepted')) met,
           (select count(*)::int from attendance d where d.user_id = p.id and d.status = 'show') + coalesce(l.shows, 0) shows,
           (select count(*)::int from attendance d where d.user_id = p.id and d.status = 'noshow') + coalesce(l.noshows, 0) noshows
    from (select count(*) filter (where s >= n)::int shows, count(*) filter (where s < n)::int noshows
          from (select r.act, count(*) filter (where e.value = 'show') s, count(*) filter (where e.value = 'noshow') n
                from ratings r cross join lateral jsonb_each_text(r.people) e
                where e.key = p.id::text and not exists (select 1 from attendance d where d.act = r.act) group by r.act) x) l) t on true
  where p.id = any (pids) and (p.id = u or not exists (select 1 from blocks b where b.blocker = p.id and b.blocked = u));

  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'title', n.title, 'tag', n.tag, 'tone', n.tone, 'act', n.act,
      'text', n.body, 'flags', n.flags, 'read', n.read, 'key', n.key, 'at', _ms(n.created_at)) order by n.created_at desc), '[]')
  into j_notes from (select * from notifications where user_id = u order by created_at desc limit 100) n;

  select coalesce(jsonb_agg(jsonb_build_object('act', act, 'ok', ok, 'stars', stars, 'host_stars', host_stars, 'people', people, 'at', _ms(created_at))), '[]')
  into j_rat from ratings where rater = u;
  select coalesce(jsonb_agg(jsonb_build_object('act', x.id, 'overdue', now() >= _plan_end(x) + interval '96 hours')), '[]') into j_due
  from activities x
  where x.host = u and x.starts_at > now() - interval '90 days' and _plan_end(x) <= now() and _plan_end(x) >= _attendance_since()
    and exists (select 1 from requests r where r.act = x.id and r.status = 'accepted')
    and not exists (select 1 from ratings g where g.act = x.id and g.rater = u);
  select count(*) into n_locked from activities a
  where not prof.face and a.audience is not null and prof.gender = any (a.audience) and a.starts_at > now()
    and not _blocked(u, a.host) and (_near(a, prof.lat, prof.lng) or (v_city is not null and _near(a, v_lat, v_lng)));
  select coalesce(jsonb_agg(msg), '[]') into j_rep from reports where reporter = u and msg is not null;
  /* ready plans you can host or join (not ones only for another gender), with how many people near you (or the city you
     browse) said they'd join, not counting you */
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'cat', t.cat, 'title', t.title, 'venue', t.venue, 'dur', t.dur, 'cap', t.cap,
      'cost', t.cost, 'aud', t.aud, 'hour', t.hour,
      'mine', exists (select 1 from template_wants w where w.tpl = t.id and w.user_id = u and w.off_at is null),
      'want', (select count(*) from template_wants w join profiles p on p.id = w.user_id
               where w.tpl = t.id and w.off_at is null and w.user_id <> u and p.suspended_at is null and not _blocked(u, p.id)
                 and (_km(coalesce(prof.lat, 30.74), coalesce(prof.lng, 76.78), coalesce(p.lat, 30.74), coalesce(p.lng, 76.78)) <= 50
                      or (v_city is not null and _km(v_lat, v_lng, coalesce(p.lat, 30.74), coalesce(p.lng, 76.78)) <= 50))))
    order by t.sort, t.id), '[]')
  into j_tpls from templates t where t.active and (t.aud is null or prof.gender = any (t.aud));
  select coalesce(jsonb_agg(blocked), '[]') into j_blk from blocks where blocker = u;

  return jsonb_build_object('me', u, 'email', em, 'now', _ms(now()),
    'verify', _verify_state(u), 'mode', _modes(),
    'profile', to_jsonb(prof) - 'email' - 'trust_met' - 'trust_shows' - 'hist',
    'people', j_people, 'acts', j_acts, 'reqs', j_reqs, 'msgs', j_msgs, 'notes', j_notes,
    'ratings', j_rat, 'reported', j_rep, 'blocked', j_blk, 'locked', n_locked, 'due', j_due, 'tpls', j_tpls,
    'cities', (select jsonb_agg(jsonb_build_array(c.k, c.name, c.lat, c.lng)) from _cities() c), 'city', v_city, 'city_auto', v_auto,
    'terms_v', 'app-v2');   -- the Terms version the app asks people to agree to (see accept_terms)
end $$;

create or replace function invite_info(p_act uuid) returns text language plpgsql security definer set search_path = public as $$
declare u uuid := _uid(); a activities; me profiles;
begin
  select * into a from activities where id = p_act;
  if not found or _blocked(u, a.host) then return 'gone'; end if;
  if a.starts_at <= now() then return 'past'; end if;
  select * into me from profiles where id = u;
  if a.audience is not null and not coalesce(me.gender = any (a.audience), false) then return 'audience'; end if;
  if a.audience is not null and not coalesce(me.face, false) then return 'verify'; end if;
  return 'ok';
end $$;

drop function if exists save_profile(jsonb);
create or replace function save_profile(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := _uid(); em text := lower(coalesce(auth.jwt() ->> 'email', '')); cur profiles; b date;
begin
  if p ? 'dob' then
    begin b := (p->>'dob')::date; exception when others then raise exception 'Enter a valid date of birth'; end;
  end if;
  select * into cur from profiles where id = u;
  if not found and b is not null and b > current_date - interval '18 years' then
    delete from auth.users where id = u;    -- no profile exists yet, so this removes everything from the attempt
    return jsonb_build_object('error', 'under18');
  end if;
  if jsonb_typeof(p->'ints') = 'array' then
    p := jsonb_set(p, '{ints}', (select coalesce(jsonb_agg(case when v = 'Fitness and sport' then 'Fitness' else v end order by o), '[]'::jsonb)
                                 from jsonb_array_elements_text(p->'ints') with ordinality e(v, o)));
  end if;
  if (not found or p ? 'ints') and jsonb_array_length(coalesce(p->'ints', '[]')) < 3 then
    raise exception 'Pick at least 3 things you like doing';
  end if;
  if (not found or p ? 'avail') and jsonb_array_length(coalesce(p->'avail', '[]')) = 0 then
    raise exception 'Pick when you''re usually free';
  end if;
  if p ? 'last_name' and btrim(coalesce(p->>'last_name', '')) = '' then
    raise exception 'Add your last name';
  end if;
  if found then
    if b is not null and b > current_date - interval '18 years' then raise exception 'You must be 18 or over to use Overhere'; end if;
    if (p ? 'gender' and cur.gender is not null and p->>'gender' is distinct from cur.gender)
       or (p ? 'dob' and cur.dob is not null and (p->>'dob')::date is distinct from cur.dob) then
      raise exception 'Your date of birth and gender can''t be changed. If one is wrong, please email us.';
    end if;
    update profiles set
      name   = coalesce(p->>'name', name),
      last_name = coalesce(btrim(p->>'last_name'), last_name),
      dob    = coalesce((p->>'dob')::date, dob),
      gender = coalesce(p->>'gender', gender),
      hood   = coalesce(p->>'hood', hood),
      lat    = case when p ? 'lat' then round((p->>'lat')::numeric, 2)::float8 else lat end,
      lng    = case when p ? 'lng' then round((p->>'lng')::numeric, 2)::float8 else lng end,
      job    = coalesce(p->>'job', job),
      bio    = coalesce(p->>'bio', bio),
      ints   = case when p ? 'ints'  then array(select jsonb_array_elements_text(p->'ints'))  else ints end,
      avail  = case when p ? 'avail' then array(select jsonb_array_elements_text(p->'avail')) else avail end,
      emo    = coalesce(p->>'emo', emo),
      usage_ok = coalesce((p->>'usage_ok')::boolean, usage_ok),
      onboarded = onboarded or coalesce((p->>'onboarded')::boolean, false)
    where id = u;
    if p->>'usage_ok' = 'false' then delete from events where participant_id = u; end if;
  else
    if coalesce(p->>'consent', '') <> 'true' then raise exception 'Please tick the consent box to continue'; end if;
    if p->>'lat' is null or p->>'lng' is null then raise exception 'Pick your area from the list, or use your current location'; end if;
    insert into profiles (id, email, name, last_name, dob, gender, hood, lat, lng, job, bio, ints, avail, emo, usage_ok, consent_version, consent_at)
    values (u, em, p->>'name', coalesce(btrim(p->>'last_name'), ''), b, p->>'gender', p->>'hood', round((p->>'lat')::numeric, 2)::float8, round((p->>'lng')::numeric, 2)::float8,
            coalesce(p->>'job', ''), coalesce(p->>'bio', ''),
            array(select jsonb_array_elements_text(coalesce(p->'ints', '[]'))), array(select jsonb_array_elements_text(coalesce(p->'avail', '[]'))),
            coalesce(p->>'emo', ''), coalesce((p->>'usage_ok')::boolean, false), 'app-v2', now());   -- app-v2: data consent + Terms and community guidelines
    if _may_prefill() then
      update participants set user_id = u where lower(email) = em and user_id is null and em <> '';
    end if;
  end if;
  return null;
end $$;

create or replace function accept_terms() returns void language plpgsql security definer set search_path = public as $$
begin
  update profiles set consent_version = 'app-v2', consent_at = now() where id = _uid();
end $$;

create or replace function save_state(s jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  if jsonb_typeof(s) <> 'object' then raise exception 'Bad settings'; end if;
  update profiles set state = s where id = _uid();
end $$;

create or replace function _far_from_home(me profiles, p jsonb) returns boolean language sql stable as $$
  select me.lat is not null and me.lng is not null and p->>'lat' is not null and p->>'lng' is not null
     and _km(me.lat, me.lng, (p->>'lat')::float8, (p->>'lng')::float8) > 50 $$;

create or replace function post_activity(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare u uuid := _uid(); me profiles; st timestamptz; nid uuid; v_cap int; v_dur int; v_tpl text;
begin
  perform _not_suspended(u);
  select * into me from profiles where id = u;
  if not found then raise exception 'Finish your profile first'; end if;
  if not me.face then raise exception 'Do the face check before posting'; end if;
  if not me.is_sample and me.face_at < now() - _face_valid() then raise exception 'Your face check is over 6 months old. Please do it again before posting'; end if;
  if (select count(*) from activities where host = u and created_at > now() - interval '1 day') >= 10 then
    raise exception 'You can post up to 10 plans a day';
  end if;
  st := to_timestamp((p->>'when')::double precision / 1000);
  if st <= now() then raise exception 'Pick a future date and time'; end if;
  if st > now() + interval '1 year' then raise exception 'Pick a date within the next year'; end if;
  v_cap := (p->>'cap')::int;
  if v_cap is null or v_cap not between 2 and 10 then raise exception 'Pick between 2 and 10 people'; end if;
  v_dur := coalesce(nullif(p->>'dur', '')::int, 2);
  if v_dur not between 1 and 24 then raise exception 'Pick a duration between 1 and 24 hours'; end if;
  if _far_from_home(me, p) then
    raise exception 'You can only post plans within 50 km of %. To post somewhere else, change your home area in Profile.', split_part(me.hood, ',', 1);
  end if;
  perform _check_words(p->>'desc');
  select id into v_tpl from templates where id = p->>'tpl' and active;   -- posted from a ready plan (_tpl_note)
  insert into activities (host, cat, description, cap, starts_at, audience, venue, cost, total, hood, lat, lng, repeat, duration_h, tpl)
  values (u, p->>'cat', trim(p->>'desc'), v_cap, st,
          case when jsonb_typeof(p->'aud') = 'array' then array(select jsonb_array_elements_text(p->'aud')) end,
          trim(p->>'venue'), p->>'cost', nullif((p->>'total')::int, 0), me.hood,
          case when p->>'lat' is null or p->>'lng' is null then me.lat else (p->>'lat')::float8 end,
          case when p->>'lat' is null or p->>'lng' is null then me.lng else (p->>'lng')::float8 end,
          nullif(p->>'repeat', ''), v_dur, v_tpl)
  returning id into nid;
  perform _ping(array['00000000-0000-0000-0000-000000000000'::uuid]);
  return nid;
end $$;

create or replace function edit_activity(p_act uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := _uid(); a activities; me profiles; st timestamptz; moved boolean; ms uuid[]; m uuid; v_cap int; v_dur int;
begin
  perform _not_suspended(u);
  select * into a from activities where id = p_act for update;
  if not found or a.host <> u then raise exception 'Only the host can edit this activity'; end if;
  if a.starts_at <= now() then raise exception 'This activity has already started'; end if;
  st := to_timestamp((p->>'when')::double precision / 1000);
  if st <= now() then raise exception 'Pick a future date and time'; end if;
  if st > now() + interval '1 year' then raise exception 'Pick a date within the next year'; end if;
  ms := _members(p_act);
  v_cap := (p->>'cap')::int;
  if v_cap is null or (v_cap not between 2 and 10 and v_cap <> a.cap) then raise exception 'Pick between 2 and 10 people'; end if;
  if v_cap < cardinality(ms) then raise exception 'Capacity can''t be less than the people already going'; end if;
  v_dur := coalesce(nullif(p->>'dur', '')::int, a.duration_h);
  if v_dur not between 1 and 24 then raise exception 'Pick a duration between 1 and 24 hours'; end if;
  select * into me from profiles where id = u;
  if ((p->>'lat')::float8 is distinct from a.lat or (p->>'lng')::float8 is distinct from a.lng) and _far_from_home(me, p) then
    raise exception 'You can only post plans within 50 km of %. To post somewhere else, change your home area in Profile.', split_part(me.hood, ',', 1);
  end if;
  perform _check_words(p->>'desc');
  moved := st <> a.starts_at or trim(p->>'venue') <> a.venue;
  update activities set cat = p->>'cat', description = trim(p->>'desc'), cap = v_cap, starts_at = st,
    audience = case when jsonb_typeof(p->'aud') = 'array' then array(select jsonb_array_elements_text(p->'aud')) end,
    venue = trim(p->>'venue'), cost = p->>'cost', total = nullif((p->>'total')::int, 0), repeat = nullif(p->>'repeat', ''),
    lat = coalesce((p->>'lat')::float8, lat), lng = coalesce((p->>'lng')::float8, lng), duration_h = v_dur
  where id = p_act;
  if cardinality(ms) > 0 then
    perform _sys(p_act, 'The host updated the details' || case when moved then ': now ' || _when(st) || ' at ' || trim(p->>'venue') else '' end);
    foreach m in array ms loop
      perform _note(m, 'update', 'Activity updated', 'Details changed', 'info', p_act,
        format('%s updated "%s"%s.', _name(u), _short(trim(p->>'desc')), case when moved then ': now ' || _when(st) || ' at ' || trim(p->>'venue') else '' end));
    end loop;
  end if;
  if _spots(p_act) <= 0 then
    if a.status = 'open' then perform _fill_up(p_act); end if;
  else
    update relist_prompts set answer = 'yes', answered_at = now() where act = p_act and answer is null;
    perform _spot_opened(p_act);
  end if;
  perform _ping(array['00000000-0000-0000-0000-000000000000'::uuid]);
end $$;

create or replace function cancel_activity(p_act uuid) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := _uid(); a activities; ms uuid[]; m uuid; others uuid[];
begin
  select * into a from activities where id = p_act for update;
  if not found or a.host <> u then raise exception 'Only the host can cancel this activity'; end if;
  ms := _members(p_act);
  select coalesce(array_agg(user_id), '{}') into others from requests where act = p_act;
  foreach m in array ms loop
    perform _note(m, 'update', 'Activity cancelled', 'Cancelled', 'bad', null, format('%s cancelled "%s".', _name(u), _short(a.description)));
  end loop;
  perform _note(u, 'update', 'Activity cancelled', 'Cancelled', 'bad', null,
    case when cardinality(ms) > 0 then cardinality(ms) || ' accepted member(s) notified.' else 'Removed from your list.' end);
  delete from activities where id = p_act;
  perform _ping(others || '00000000-0000-0000-0000-000000000000'::uuid);
end $$;

create or replace function request_join(p_act uuid, p_note text) returns text language plpgsql security definer set search_path = public as $$
declare u uuid := _uid(); me profiles; a activities; rid uuid;
begin
  perform _not_suspended(u);
  select * into me from profiles where id = u;
  if not found then raise exception 'Finish your profile first'; end if;
  if not me.face then raise exception 'Do the face check before asking to join'; end if;
  if not me.is_sample and me.face_at < now() - _face_valid() then raise exception 'Your face check is over 6 months old. Please do it again before asking to join'; end if;
  if (select count(*) from requests where user_id = u and created_at > now() - interval '1 day') >= 50 then
    raise exception 'You have sent a lot of requests today. Please try again tomorrow.';
  end if;
  select * into a from activities where id = p_act for update;
  if not found or a.starts_at <= now() then raise exception 'That activity is no longer available'; end if;
  if a.host = u then raise exception 'This is your own activity'; end if;
  if not _eligible(a, u) then raise exception 'This activity isn''t open to you'; end if;
  if exists (select 1 from requests where act = p_act and user_id = u) then raise exception 'You already asked to join this one'; end if;
  if a.status = 'full' or _spots(p_act) <= 0 then raise exception 'This plan is full'; end if;
  insert into requests (act, user_id, note, status) values (p_act, u, left(coalesce(p_note, ''), 100), 'pending') returning id into rid;
  perform _note(a.host, 'req', 'New join request', 'Pending', 'warn', p_act, format('%s wants to join "%s".', me.name, _short(a.description)));
  if _is_sample(a.host) then perform _accept(rid); end if;
  perform _ping(array[u, a.host]);
  return (select status from requests where id = rid);
end $$;

create or replace function withdraw_request(p_act uuid) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := _uid(); h uuid;
begin
  delete from requests where act = p_act and user_id = u and status in ('pending', 'waitlist');
  select host into h from activities where id = p_act;
  perform _ping(array[u, h]);
end $$;

create or replace function decide_request(p_req uuid, p_accept boolean) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := _uid(); r requests; a activities;
begin
  select * into r from requests where id = p_req;
  if not found then raise exception 'That request is gone'; end if;
  select * into a from activities where id = r.act;
  if a.host <> u then raise exception 'Only the host can decide'; end if;
  if a.starts_at <= now() then raise exception 'This activity has already started'; end if;
  if r.status <> 'pending' then return; end if;
  if p_accept then
    if _spots(a.id) <= 0 then raise exception 'This activity is full'; end if;
    perform _accept(p_req);
  else
    update requests set status = 'rejected' where id = p_req;
  end if;
  perform _ping(array[u, r.user_id]);
end $$;

drop function if exists leave_activity(uuid);
create or replace function leave_activity(p_act uuid, p_reason text default null) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := _uid(); a activities; why text := left(btrim(coalesce(p_reason, '')), 200); private boolean;
begin
  select * into a from activities where id = p_act;
  if not found or not exists (select 1 from requests where act = p_act and user_id = u and status = 'accepted') then
    raise exception 'You are not in this activity';
  end if;
  if why = '' then why := 'No reason given'; end if;
  private := why in ('Feel uncomfortable with the group', 'Feel unsafe');
  perform _exit(p_act, u, 'opt-out', why, u);
  if private then
    insert into reports (reporter, act, reason, note)
    values (u, p_act, left('Opted out: ' || why, 80), 'Review the group chat and the accepted members.');
  end if;
  perform _sys(p_act, _name(u) || ' left the plan' || case when private then '' else ': ' || why end);
  perform _note(a.host, 'update', 'Someone left', 'Left', 'info', p_act,
    format('%s left "%s"%s.', _name(u), _short(a.description), case when private then '' else ' (' || why || ')' end));
  perform _ping(array[u, a.host] || _members(p_act));
end $$;

drop function if exists remove_member(uuid, uuid);
create or replace function remove_member(p_act uuid, p_user uuid, p_reason text default null) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := _uid(); a activities; why text := left(btrim(coalesce(p_reason, '')), 200);
begin
  select * into a from activities where id = p_act;
  if not found or a.host <> u then raise exception 'Only the host can remove people'; end if;
  if not exists (select 1 from requests where act = p_act and user_id = p_user and status = 'accepted') then
    raise exception 'They are not in this activity';
  end if;
  if why = '' then why := 'No reason given'; end if;
  perform _exit(p_act, p_user, 'removed', why, u);
  if why in ('Harassment or unwelcome messages', 'Unsafe or inappropriate conduct') then
    insert into reports (reporter, target, act, reason, note) values (u, p_user, p_act, left('Removed: ' || why, 80), 'Removed by the host.');
  end if;
  perform _sys(p_act, _name(p_user) || ' was removed by the host: ' || why);
  perform _note(p_user, 'update', 'Removed from activity', 'Removed', 'bad', p_act,
    format('%s removed you from "%s" and its group chat. Reason: %s', _name(u), _short(a.description), why));
  perform _ping(array[u, p_user] || _members(p_act));
end $$;

create or replace function relist_spot(p_act uuid, p_relist boolean) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := _uid(); a activities; n int;
begin
  select * into a from activities where id = p_act for update;
  if not found or a.host <> u then raise exception 'Only the host can do this'; end if;
  if not exists (select 1 from relist_prompts where act = p_act and answer is null) then return; end if;
  update relist_prompts set answer = case when p_relist then 'yes' else 'no' end, answered_at = now()
  where act = p_act and answer is null;
  if p_relist then
    if a.starts_at > now() and _spots(p_act) > 0 then
      update activities set status = 'open' where id = p_act;
      perform _sys(p_act, 'The host opened the free spot again');
    end if;
  else
    n := cardinality(_members(p_act));
    update activities set cap = greatest(n, 2), status = 'full' where id = p_act;   -- never under 2 guests; 'full' still stops new requests
  end if;
  perform _ping(array[u, '00000000-0000-0000-0000-000000000000'::uuid] || _members(p_act));
end $$;

create or replace function _chat_closed(a activities) returns boolean language sql stable as $$
  select _plan_end(a) < now() - interval '1 hour' $$;

create or replace function send_message(p_act uuid, p_body text, p_poll jsonb default null) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := _uid(); a activities; body text := trim(coalesce(p_body, '')); poll jsonb;
begin
  perform _not_suspended(u);
  select * into a from activities where id = p_act;
  if not found or not (a.host = u or u = any (_members(p_act))) then raise exception 'Only members can message this group'; end if;
  if _chat_closed(a) then raise exception 'This chat closed an hour after the plan ended'; end if;
  if p_poll is not null then
    if jsonb_typeof(p_poll -> 'opts') <> 'array' or jsonb_array_length(p_poll -> 'opts') not between 2 and 4
       or char_length(coalesce(p_poll ->> 'q', '')) not between 1 and 80 then raise exception 'Add a question and 2 to 4 options'; end if;
    poll := jsonb_build_object('q', p_poll ->> 'q', 'opts', (select jsonb_agg(left(x, 40)) from jsonb_array_elements_text(p_poll -> 'opts') x));
    body := 'Poll: ' || (p_poll ->> 'q');
  end if;
  if body = '' then raise exception 'Type a message'; end if;
  if (select count(*) from messages where sender = u and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Slow down a little: too many messages in a minute';
  end if;
  insert into messages (act, sender, body, poll) values (p_act, u, left(body, 500), poll);
  perform _chat_note(p_act, u, left(body, 200));
  perform _ping(array[a.host] || _members(p_act));
end $$;

create or replace function vote(p_msg bigint, p_opt int) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := _uid(); m messages; a activities;
begin
  select * into m from messages where id = p_msg;
  if not found or m.poll is null then raise exception 'That poll is gone'; end if;
  select * into a from activities where id = m.act;
  if not (a.host = u or u = any (_members(a.id))) then raise exception 'Only members can vote'; end if;
  if _chat_closed(a) then raise exception 'This chat closed an hour after the plan ended'; end if;
  if p_opt < 0 or p_opt >= jsonb_array_length(m.poll -> 'opts') then raise exception 'Pick an option'; end if;
  if exists (select 1 from poll_votes where msg = p_msg and user_id = u and opt = p_opt) then
    delete from poll_votes where msg = p_msg and user_id = u;
  else
    insert into poll_votes (msg, user_id, opt) values (p_msg, u, p_opt) on conflict (msg, user_id) do update set opt = excluded.opt;
  end if;
  perform _ping(array[a.host] || _members(a.id));
end $$;

drop function if exists rate_activity(uuid, text, int, jsonb);
create or replace function rate_activity(p_act uuid, p_ok text, p_stars int, p_people jsonb default null, p_host_stars int default null)
returns void language plpgsql security definer set search_path = public as $$
declare u uuid := _uid(); a activities;
begin
  select * into a from activities where id = p_act;
  if not found then raise exception 'That plan is gone'; end if;
  if a.host = u then perform record_attendance(p_act, p_ok, p_stars, coalesce(p_people, '{}')); return; end if;
  if not exists (select 1 from attendance where act = p_act and user_id = u and status = 'show') then
    raise exception 'You can rate this once the host has recorded who was there';
  end if;
  if p_ok is null or p_ok not in ('yes', 'no') or p_stars is null or p_stars not between 1 and 5 then raise exception 'Pick a rating'; end if;
  if p_host_stars is not null and p_host_stars not between 1 and 5 then raise exception 'Pick a rating for the host'; end if;
  insert into ratings (act, rater, ok, stars, host_stars, people) values (p_act, u, p_ok, p_stars, p_host_stars, '{}')
  on conflict (act, rater) do update set ok = excluded.ok, stars = excluded.stars, host_stars = excluded.host_stars, created_at = now();
  if p_ok = 'no' then insert into reports (reporter, act, reason) values (u, p_act, 'Check-in: something went wrong'); end if;
  update notifications set read = true where user_id = u and key = 'rate:' || p_act;
  perform _ping(array[u, a.host]);
end $$;

create or replace function record_attendance(p_act uuid, p_ok text, p_stars int, p_people jsonb) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := _uid(); a activities; ms uuid[]; m uuid; st text; first boolean;
begin
  select * into a from activities where id = p_act;
  if not found or a.host <> u then raise exception 'Only the host records attendance'; end if;
  if _plan_end(a) > now() then raise exception 'You can record attendance once the plan has ended'; end if;
  if p_ok is null or p_ok not in ('yes', 'no') or p_stars is null or p_stars not between 1 and 5 then raise exception 'Rate the plan first'; end if;
  ms := _members(p_act);
  foreach m in array ms loop
    if coalesce(p_people ->> m::text, '') not in ('show', 'noshow') then raise exception 'Mark everyone as there or a no-show'; end if;
  end loop;
  first := not exists (select 1 from ratings where act = p_act and rater = u);
  insert into ratings (act, rater, ok, stars, people)
  values (p_act, u, p_ok, p_stars, (select coalesce(jsonb_object_agg(x::text, p_people ->> x::text), '{}') from unnest(ms) x))
  on conflict (act, rater) do update set ok = excluded.ok, stars = excluded.stars, people = excluded.people, created_at = now();
  foreach m in array ms loop
    st := p_people ->> m::text;
    insert into attendance (act, user_id, status) values (p_act, m, st)
    on conflict (act, user_id) do update set status = excluded.status, marked_at = now();
    if st = 'show' then
      perform _note(m, 'remind', 'How was it?', 'Rate', 'acc', p_act,
        format('%s marked you as there for "%s". Rate the host and the plan.', _name(u), _short(a.description)), '{check}', 'rate:' || p_act);
    else
      insert into exit_events (act, user_id, kind, by_user)
      select p_act, m, 'no-show', u where not exists (select 1 from exit_events e where e.act = p_act and e.user_id = m and e.kind = 'no-show');
      perform _note(m, 'remind', 'We missed you', 'Check in', 'warn', p_act,
        format('%s marked you as not there at "%s". If something came up, tell them what happened, or let us know if that''s not right.',
               _name(u), _short(a.description)), '{check}', 'noshow:' || p_act);
    end if;
  end loop;
  update notifications set read = true where user_id = u and key like 'close:' || p_act || ':%';
  if p_ok = 'no' and first then insert into reports (reporter, act, reason) values (u, p_act, 'Check-in: something went wrong'); end if;
  perform _ping(array[u] || ms);
end $$;

create or replace function noshow_reply(p_act uuid, p_reply text, p_dispute boolean default false) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := _uid(); a activities; why text := left(btrim(coalesce(p_reply, '')), 300); dis boolean := coalesce(p_dispute, false);
begin
  select * into a from activities where id = p_act;
  if not exists (select 1 from attendance where act = p_act and user_id = u and status = 'noshow') then
    raise exception 'There''s nothing to answer here';
  end if;
  if why = '' and not dis then raise exception 'Say what happened'; end if;
  update attendance set reply = nullif(why, ''), disputed = dis, replied_at = now() where act = p_act and user_id = u;
  update exit_events set reason = left(why, 200) where act = p_act and user_id = u and kind = 'no-show';
  if dis then insert into reports (reporter, target, act, reason, note) values (u, a.host, p_act, 'Disputed a no-show', why); end if;
  perform _note(a.host, 'update', case when dis then 'No-show disputed' else 'About a no-show' end, case when dis then 'Disputed' else 'Reply' end,
    'info', p_act, format('%s %s "%s"%s', _name(u), case when dis then 'says they were at' else 'explained missing' end,
    _short(a.description), case when why <> '' then ': ' || why else '.' end));
  update notifications set read = true where user_id = u and key = 'noshow:' || p_act;
  perform _ping(array[u, a.host]);
end $$;

create or replace function report(p_target uuid, p_act uuid, p_msg bigint, p_reason text, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := _uid(); ma uuid;
begin
  if (select count(*) from reports where reporter = u and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You have sent a lot of reports today. Please email us instead.';
  end if;
  if p_msg is not null then
    select act into ma from messages where id = p_msg;
    if ma is null or not exists (select 1 from activities a where a.id = ma and (a.host = u or u = any (_members(a.id)))) then
      raise exception 'That message is gone';
    end if;
  end if;
  insert into reports (reporter, target, act, msg, msg_text, reason, note)
  values (u, p_target, p_act, p_msg, (select body from messages where id = p_msg), left(p_reason, 80), left(coalesce(p_note, ''), 500));
end $$;

/* An email to the team for each new report, straight from the database through Resend (pg_net, the same as push).
   It needs the Resend key in Vault, saved once in the SQL editor:
     select vault.create_secret('<the RESEND_API_KEY of the Edge Functions>', 'resend_api_key');
   Without it, or if anything fails, the report is still saved. A host removing someone ("Removed: ...") is only
   listed in the dashboard. Safety reasons say URGENT in the subject. */
create or replace function _report_email() returns trigger language plpgsql security definer set search_path = public as $$
declare k text; a activities; n int; who text; subj text; body text;
begin
  if new.reason like 'Removed: %' then return null; end if;
  select decrypted_secret into k from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
  if k is null then return null; end if;
  select * into a from activities where id = new.act;
  who := case when new.target is null then 'a plan' else _name(new.target) end;
  select count(*) into n from reports where status = 'open'
    and (target = new.target or (new.target is null and target is null and act = new.act));
  subj := case when new.reason in ('Made me feel unsafe', 'Check-in: something went wrong') then 'URGENT: ' else '' end
       || 'Report about ' || who || ': ' || new.reason;
  body := concat_ws(E'\n\n',
    'Reported: ' || case when new.target is null then 'no one in particular (about a plan)' else who || ' (' || new.target || ')' end,
    'By: ' || case when new.reporter is null then 'someone' else _name(new.reporter) || ' (' || new.reporter || ')' end,
    case when a.id is not null then 'Plan: ' || a.description || ', ' || _when(a.starts_at) || ' at ' || a.venue end,
    'Reason: ' || new.reason,
    case when new.note <> '' then 'Their note: ' || new.note end,
    case when new.msg_text is not null then 'The message: "' || new.msg_text || '"' end,
    'Open reports about ' || case when new.target is null then 'this plan' else 'this person' end || ' now: ' || n,
    'Review it in the dashboard, under Reports: https://overhere.social/addmin/');
  perform net.http_post(url := 'https://api.resend.com/emails',
    body := jsonb_build_object('from', 'Overhere alerts <alerts@mail.overhere.social>',
              'to', jsonb_build_array(coalesce((select v from app_config where app_config.k = 'alert_to'), 'admin@overhere.social')),
              'subject', left(subj, 200), 'text', body),
    headers := jsonb_build_object('Authorization', 'Bearer ' || k, 'Content-Type', 'application/json'));
  update reports set emailed = true where id = new.id;
  return null;
exception when others then
  return null;
end $$;
drop trigger if exists reports_email on reports;
create trigger reports_email after insert on reports for each row execute function _report_email();
revoke all on function _report_email() from public, anon, authenticated;

/* The Reports panel of the dashboard (addmin/): open reports, who is suspended, and the last 30 decisions. */
create or replace function admin_reports(pass text) returns jsonb language plpgsql security definer set search_path = public as $$
declare e text := _admin_err(pass);
begin
  if e is not null then return jsonb_build_object('error', e); end if;
  return jsonb_build_object(
    'open', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'at', _ms(r.created_at), 'reason', r.reason, 'note', r.note, 'msg_text', r.msg_text,
        'reporter', r.reporter, 'reporter_name', case when r.reporter is not null then _name(r.reporter) end,
        'target', r.target, 'target_name', case when r.target is not null then _name(r.target) end,
        'photo', t.photo, 'suspended', t.suspended_at is not null,
        'act', r.act, 'plan', x.description, 'plan_at', _ms(x.starts_at), 'msg', r.msg,
        'chat_n', case when r.act is not null then (select count(*) from messages m where m.act = r.act) end,
        'past', (select jsonb_object_agg(q.status, q.c) from (select o.status, count(*) c from reports o
                 where o.target = r.target and o.status <> 'open' group by o.status) q))
      order by r.created_at), '[]')
      from reports r left join profiles t on t.id = r.target left join activities x on x.id = r.act
      where r.status = 'open'),
    'suspended', (select coalesce(jsonb_agg(jsonb_build_object('user', p.id, 'name', p.name, 'photo', p.photo,
        'since', _ms(p.suspended_at), 'note', p.suspended_note) order by p.suspended_at desc), '[]')
      from profiles p where p.suspended_at is not null),
    'handled', (select coalesce(jsonb_agg(q.h order by q.hat desc), '[]') from (
      select r.handled_at hat, jsonb_build_object('at', _ms(r.handled_at), 'status', r.status, 'note', r.admin_note,
        'reason', r.reason, 'target_name', case when r.target is not null then _name(r.target) end, 'plan', x.description) h
      from reports r left join activities x on x.id = r.act where r.status <> 'open' and r.handled_at is not null
      order by r.handled_at desc limit 30) q));
end $$;

/* The group chat behind a report, for the Reports panel (addmin/), loaded only when the team opens it. For a report
   about a plan or a message: that plan's chat. For a report about a person with no plan: the chats the person who
   reported and the person reported were both in (host, or in the group at some point), the 3 most recent. Every
   message (the last 500 of each chat) with its sender, and whether it was reported or sent by the person reported.
   The privacy policy says the team may read a whole chat when something in it is reported. */
create or replace function admin_report_chat(pass text, p_report uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare e text := _admin_err(pass); r reports; acts uuid[];
begin
  if e is not null then return jsonb_build_object('error', e); end if;
  select * into r from reports where id = p_report;
  if not found then return jsonb_build_object('error', 'That report is gone. Reload the dashboard.'); end if;
  if r.act is not null then acts := array[r.act];
  elsif r.target is not null and r.reporter is not null then
    select coalesce(array_agg(id order by starts_at desc), '{}') into acts from (
      select a.id, a.starts_at from activities a
      where (a.host = r.reporter or exists (select 1 from requests q where q.act = a.id and q.user_id = r.reporter and q.status in ('accepted', 'left', 'removed')))
        and (a.host = r.target or exists (select 1 from requests q where q.act = a.id and q.user_id = r.target and q.status in ('accepted', 'left', 'removed')))
      order by a.starts_at desc limit 3) s;
  else acts := '{}';
  end if;
  return jsonb_build_object('chats', (select coalesce(jsonb_agg(jsonb_build_object(
      'act', a.id, 'plan', a.description, 'plan_at', _ms(a.starts_at), 'host', _name(a.host),
      'msgs', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', m.id, 'at', _ms(m.created_at), 'from', m.sender, 'name', case when m.sender is not null then _name(m.sender) end,
          'sys', m.sys, 'body', m.body, 'poll', m.poll,
          'reported', exists (select 1 from reports o where o.msg = m.id),
          'target', m.sender is not null and m.sender = r.target) order by m.created_at), '[]')
        from (select * from messages where act = a.id order by created_at desc limit 500) m))
      order by a.starts_at desc), '[]')
    from activities a where a.id = any (acts)));
end $$;

/* The team's decision on the open reports about one person (or one plan), all closed together: dismissed (no action),
   warned (a notice to them in Updates) or suspended (_not_suspended, until admin_lift_suspension). The note is shown
   to them when warned or suspended. Each person who reported gets a thank-you that doesn't say what was decided. */
create or replace function admin_act_report(pass text, p_reports uuid[], p_action text, p_note text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e text := _admin_err(pass); n int; tg uuid[]; v_note text := left(trim(coalesce(p_note, '')), 300); r record;
begin
  if e is not null then return jsonb_build_object('error', e); end if;
  if p_action not in ('dismissed', 'warned', 'suspended') then raise exception 'Unknown action'; end if;
  select count(*), array_agg(distinct target) filter (where target is not null) into n, tg
  from reports where id = any (p_reports) and status = 'open';
  if n = 0 then raise exception 'These reports were already handled. Reload the dashboard.'; end if;
  if p_action <> 'dismissed' and coalesce(cardinality(tg), 0) <> 1 then
    raise exception 'Warn and suspend need reports about one person';
  end if;
  update reports set status = p_action, handled_at = now(), admin_note = v_note where id = any (p_reports) and status = 'open';
  if p_action = 'warned' then
    perform _note(tg[1], 'update', 'A message from the Overhere team', 'Safety', 'warn', null,
      'We looked into a report about you. Please keep to our Community guidelines (overhere.social/guidelines) so everyone feels safe.'
      || case when v_note <> '' then ' ' || v_note else '' end);
  elsif p_action = 'suspended' then
    update profiles set suspended_at = coalesce(suspended_at, now()), suspended_note = v_note where id = tg[1];
    perform _note(tg[1], 'update', 'Your account is suspended', 'Account', 'warn', null,
      'After looking into a report, we have suspended your account: for now you can''t post plans, ask to join or send messages.'
      || case when v_note <> '' then ' ' || v_note else '' end || ' If you think this is a mistake, email admin@overhere.social.');
  end if;
  for r in select distinct on (reporter) reporter, id from reports
           where id = any (p_reports) and reporter is not null and reporter is distinct from tg[1] order by reporter, created_at loop
    perform _note(r.reporter, 'update', 'Thanks for your report', 'Safety', 'ok', null,
      'Our team has looked into your report. Thank you for helping keep Overhere safe.', '{}', 'report-done:' || r.id);
  end loop;
  return jsonb_build_object('ok', true, 'handled', n);
end $$;

create or replace function admin_lift_suspension(pass text, p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e text := _admin_err(pass);
begin
  if e is not null then return jsonb_build_object('error', e); end if;
  update profiles set suspended_at = null, suspended_note = '' where id = p_user and suspended_at is not null;
  if not found then raise exception 'They are not suspended'; end if;
  perform _note(p_user, 'update', 'Your account is active again', 'Account', 'ok', null,
    'You can post plans, ask to join and send messages again. Thanks for your patience.');
  return jsonb_build_object('ok', true);
end $$;

create or replace function block_user(p_user uuid) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := _uid();
begin
  if p_user = u then raise exception 'You can''t block yourself'; end if;
  insert into blocks (blocker, blocked) values (u, p_user) on conflict do nothing;
  update requests set status = 'rejected'
  where user_id = p_user and status in ('pending', 'waitlist') and act in (select id from activities where host = u);
  perform _ping(array[u, p_user]);
end $$;

create or replace function unblock_user(p_user uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  delete from blocks where blocker = _uid() and blocked = p_user;
  perform _ping(array[_uid(), p_user]);
end $$;

create or replace function add_notification(p_kind text, p_title text, p_tag text, p_tone text, p_act uuid, p_body text, p_flags text[], p_key text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from notifications where user_id = _uid() and created_at > now() - interval '1 day') >= 200 then return; end if;
  perform _note(_uid(), p_kind, p_title, p_tag, p_tone, p_act, p_body,
                array(select f from unnest(coalesce(p_flags, '{}')) f where f in ('check', 'safe', 'chat')), left(p_key, 80));
end $$;

create or replace function read_notifications(p_ids uuid[]) returns void language plpgsql security definer set search_path = public as $$
begin
  update notifications set read = true where user_id = _uid() and not read and (p_ids is null or id = any (p_ids));
end $$;

create or replace function save_push_token(p_token text, p_platform text) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_token is null or p_token !~ '^ExponentPushToken\[[A-Za-z0-9_-]{1,180}\]$' then raise exception 'Bad push token'; end if;
  if not exists (select 1 from profiles where id = _uid()) then return; end if;
  insert into push_tokens (token, user_id, platform) values (p_token, _uid(), left(coalesce(p_platform, ''), 10))
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end $$;

create or replace function forget_push_token(p_token text) returns void language sql security definer set search_path = public as $$
  update push_tokens set user_id = null, updated_at = now() where token = p_token and user_id = _uid() $$;

create extension if not exists pg_net with schema extensions;
create or replace function _push_note() returns trigger language plpgsql security definer set search_path = public as $$
declare msgs jsonb;
begin
  if coalesce((select v from app_config where k = 'push'), 'off') <> 'on' then return null; end if;
  -- priority 'high': without it Expo sends Android 'normal', which FCM holds back while the phone is idle or the app
  -- is in the background, so notifications only turned up once the app was opened.
  select jsonb_agg(jsonb_build_object('to', t.token, 'title', new.title, 'body', new.body, 'sound', 'default',
           'priority', 'high', 'channelId', 'default', 'data', jsonb_build_object('act', new.act, 'chat', 'chat' = any (new.flags), 'key', new.key)))
    into msgs from push_tokens t where t.user_id = new.user_id;
  if msgs is null then return null; end if;
  perform net.http_post(url := 'https://exp.host/--/api/v2/push/send', body := msgs,
                        headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb);
  return null;
exception when others then
  return null;
end $$;
drop trigger if exists notifications_push on notifications;
create trigger notifications_push after insert or update of created_at on notifications
  for each row execute function _push_note();
revoke all on function _push_note() from public, anon, authenticated;

drop function if exists _admin_ok(text);
create or replace function _admin_err(p_pass text) returns text language plpgsql as $$
begin
  if (select count(*) from admin_fails where at > now() - interval '15 minutes') >= 20 then
    return 'Too many wrong passwords. The dashboard is locked for 15 minutes.';
  end if;
  if p_pass is not null and exists (select 1 from admin_secret s where s.pass = extensions.crypt(p_pass, s.pass)) then return null; end if;
  insert into admin_fails default values;
  delete from admin_fails where at < now() - interval '1 day';
  perform pg_sleep(0.5);                     -- slows down password guessing
  return 'wrong password';
end $$;

create or replace function admin_stats(pass text) returns jsonb language plpgsql security definer set search_path = public as $$
declare e text := _admin_err(pass);
begin
  if e is not null then return jsonb_build_object('error', e); end if;
  return jsonb_build_object(
    'participants',   (select count(*) from profiles where not is_sample),
    'by_gender',      (select coalesce(jsonb_object_agg(gender, n), '{}') from (select gender, count(*) n from profiles where not is_sample group by gender) x),
    'by_city',        (select coalesce(jsonb_object_agg(c, n), '{}') from (select trim(regexp_replace(hood, '^.*,', '')) c, count(*) n from profiles where not is_sample group by 1) x),
    'by_interest',    (select coalesce(jsonb_object_agg(i, n), '{}') from (select unnest(ints) i, count(*) n from profiles where not is_sample group by 1) x),
    'signups_by_day', (select coalesce(jsonb_object_agg(d, n), '{}') from (select to_char(created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') d, count(*) n from profiles where not is_sample and created_at > now() - interval '30 days' group by 1) x),
    'feedback',       (select count(*) from feedback),
    'rated',          (select count(*) from feedback where rating is not null),
    'avg_rating',     (select round(avg(rating)::numeric, 2) from feedback),
    'rating_dist',    (select coalesce(jsonb_object_agg(rating, n), '{}') from (select rating, count(*) n from feedback where rating is not null group by rating) x),
    'would_use',      (select coalesce(jsonb_object_agg(coalesce(would_use, 'No answer'), n), '{}') from (select would_use, count(*) n from feedback
                         where coalesce(source, 'landing') not like 'micro:%' group by would_use) x),
    'by_source',      (select coalesce(jsonb_object_agg(src, n), '{}') from (select coalesce(source, 'landing') src, count(*) n from feedback group by 1) x),
    'quotes',         (select coalesce(jsonb_agg(jsonb_build_object('rating', rating, 'liked', liked, 'improve', improve, 'at', created_at) order by created_at desc), '[]')
                         from (select * from feedback where consent_quote and (liked is not null or improve is not null) order by created_at desc limit 30) x),
    'events',         (select coalesce(jsonb_object_agg(name, n), '{}') from (select name, count(*) n from events v
                         where v.participant_id in (select id from profiles where not is_sample) group by name) x),
    'micro',          (select coalesce(jsonb_object_agg(m, jsonb_build_object('avg', a, 'n', n)), '{}')
                         from (select props->>'moment' m, round(avg((props->>'score')::int), 2) a, count(*) n from events v
                               where v.participant_id in (select id from profiles where not is_sample)
                                 and name = 'micro_feedback' and props->>'score' ~ '^[1-4]$' and props->>'moment' ~ '^[a-z_]{1,20}$' group by 1) x),
    'tried',          (select count(*) from profiles p where not p.is_sample
                         and (exists (select 1 from activities a where a.host = p.id) or exists (select 1 from requests r where r.user_id = p.id))),
    'sessions_30d',   (select count(distinct session_id) from events v
                         where v.participant_id in (select id from profiles where not is_sample) and created_at > now() - interval '30 days')
  );
end $$;

create or replace function admin_reviews(pass text) returns jsonb language plpgsql security definer set search_path = public as $$
declare e text := _admin_err(pass);
begin
  if e is not null then return jsonb_build_object('error', e); end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('user', p.id, 'name', p.name, 'kind', k.kind, 'since', _ms(c.first_at), 'photo', p.photo, 'photo2', p.photo2,
                                      'attempts', c.attempts, 'fails', c.fails, 'best', c.best, 'rounds', c.rounds,
                                      'until', (s -> k.kind -> 'until'))
                                    order by c.first_at), '[]')
          from profiles p cross join unnest(array['face','kyc']) k(kind)
          cross join lateral (select _verify_state(p.id) s) st
          cross join lateral (select coalesce(max(x.seq), 0) dec from verifications x
                              where x.user_id = p.id and x.kind = k.kind and x.status in ('passed','approved','rejected')) d
          cross join lateral (select min(w.created_at) filter (where w.status = 'review') first_at,
                                     count(*) filter (where w.status = 'review') rounds,
                                     count(*) filter (where w.status = 'started' or (w.status = 'failed' and w.provider = 'simulated')) attempts,
                                     count(*) filter (where w.status = 'failed') fails,
                                     max(w.score) best
                              from verifications w where w.user_id = p.id and w.kind = k.kind and w.seq > d.dec) c
          where not p.is_sample and (s -> k.kind ->> 'pending')::boolean);
end $$;

drop function if exists admin_decide_review(text, uuid, text, boolean);
create or replace function admin_decide_review(pass text, p_user uuid, p_kind text, p_approve boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e text := _admin_err(pass);
begin
  if e is not null then return jsonb_build_object('error', e); end if;
  if p_kind not in ('face', 'kyc') or not coalesce((_verify_state(p_user) -> p_kind ->> 'pending')::boolean, false) then
    raise exception 'Nothing to review';
  end if;
  insert into verifications (user_id, kind, status, provider)
  values (p_user, p_kind, case when p_approve then 'approved' else 'rejected' end, 'reviewer');
  if p_approve then
    if p_kind = 'face' then update profiles set face = true, face_at = now() where id = p_user;
    else update profiles set kyc = true where id = p_user; end if;
  end if;
  perform _note(p_user, 'update', case when p_approve then 'Verification approved' else 'Please try the check again' end,
    case when p_kind = 'face' then 'Face check' else 'ID check' end, case when p_approve then 'ok' else 'warn' end, null,
    case when p_approve then 'A person on our team reviewed your check and approved it.'
         else format('A person on our team reviewed your check. You have %s new tries: please try again in good light, facing the camera.', _verify_max()) end);
  return jsonb_build_object('ok', true);
end $$;

create or replace function verify_alert_claim_service(p_user uuid, p_kind text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r verifications; vs jsonb := _verify_state(p_user);
begin
  if not coalesce((vs -> p_kind ->> 'review')::boolean, false) then return jsonb_build_object('claim', false); end if;
  select * into r from verifications where user_id = p_user and kind = p_kind and status = 'review' order by seq desc limit 1 for update;
  if r.id is null or coalesce((r.detail ->> 'emailed')::boolean, false) then return jsonb_build_object('claim', false); end if;
  update verifications set detail = detail || '{"emailed": true}' where id = r.id;
  return jsonb_build_object('claim', true, 'name', _name(p_user), 'until', _when(r.created_at + _verify_block()),
    'rounds', (select count(*) from verifications w where w.user_id = p_user and w.kind = p_kind and w.status = 'review'
               and w.seq > coalesce((select max(x.seq) from verifications x where x.user_id = p_user and x.kind = p_kind
                                     and x.status in ('passed','approved','rejected')), 0)),
    -- every try since their last pass or decision, including the round before the quiet wait
    'tries', (select count(*) from verifications w where w.user_id = p_user and w.kind = p_kind
              and (w.status = 'started' or (w.status = 'failed' and w.provider = 'simulated'))
              and w.seq > coalesce((select max(x.seq) from verifications x where x.user_id = p_user and x.kind = p_kind
                                    and x.status in ('passed','approved','rejected')), 0)));
end $$;

create or replace function face_frames_keep_service() returns uuid[]
language sql security definer set search_path = public as $$
  select coalesce(array_agg(distinct v.user_id), '{}') from verifications v
  where v.kind = 'face' and v.status = 'failed' and v.provider <> 'simulated'
    and v.seq > coalesce((select max(x.seq) from verifications x where x.user_id = v.user_id and x.kind = 'face'
                          and x.status in ('passed','approved','rejected')), 0) $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('face-review', 'face-review', false, 2097152, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table if not exists otp_guard (
  phone_hash    text primary key check (phone_hash ~ '^[0-9a-f]{64}$'),
  fails         int not null default 0,
  window_start  timestamptz,
  blocked_until timestamptz,
  updated_at    timestamptz not null default now()
);
alter table otp_guard enable row level security;
revoke all on table otp_guard from anon, authenticated;

create or replace function _otp_max() returns int language sql immutable as $$ select 5 $$;
create or replace function _otp_block() returns interval language sql immutable as $$ select interval '1 hour' $$;

create or replace function otp_guard_check_service(p_hash text) returns bigint
language sql security definer set search_path = public as $$
  select _ms(blocked_until) from otp_guard where phone_hash = p_hash and blocked_until > now() $$;

create or replace function otp_guard_fail_service(p_hash text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare g otp_guard;
begin
  if p_hash !~ '^[0-9a-f]{64}$' then raise exception 'Bad request'; end if;
  insert into otp_guard (phone_hash) values (p_hash) on conflict (phone_hash) do nothing;
  select * into g from otp_guard where phone_hash = p_hash for update;
  if g.blocked_until > now() then return jsonb_build_object('blocked', true, 'until', _ms(g.blocked_until), 'fresh', false); end if;
  if g.window_start is null or g.window_start < now() - _otp_block() then g.fails := 0; g.window_start := now(); end if;
  g.fails := g.fails + 1;
  if g.fails >= _otp_max() then
    update otp_guard set fails = 0, window_start = null, blocked_until = now() + _otp_block(), updated_at = now() where phone_hash = p_hash;
    return jsonb_build_object('blocked', true, 'until', _ms(now() + _otp_block()), 'fresh', true);
  end if;
  update otp_guard set fails = g.fails, window_start = g.window_start, updated_at = now() where phone_hash = p_hash;
  return jsonb_build_object('blocked', false, 'left', _otp_max() - g.fails, 'fresh', false);
end $$;

create or replace function otp_guard_ok_service(p_hash text) returns void
language sql security definer set search_path = public as $$
  update otp_guard set fails = 0, window_start = null, updated_at = now() where phone_hash = p_hash $$;

/* The waitlist (overhere.social/waitlist). Only the "waitlist" Edge Function reaches it: it checks the form and the
   CAPTCHA, calls these, and sends the two emails: "Confirm my place" after the form, and "you're on the waitlist" after
   that click, which sets confirmed_at. The dashboard shows and exports the list (admin_waitlist). */
create table if not exists waitlist (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  first_name   text not null check (char_length(first_name) between 1 and 40),
  email        text not null unique check (email = lower(email) and char_length(email) between 5 and 120 and email like '%_@_%._%'),
  city         text not null check (char_length(city) between 2 and 60),
  area         text check (char_length(area) between 1 and 80),
  source       text check (source in ('instagram','linkedin','reddit','threads','friend','other')),
  age_ok       boolean not null check (age_ok),
  privacy_ok   boolean not null check (privacy_ok),
  confirmed_at timestamptz,
  token        uuid not null unique default gen_random_uuid(),   -- in the email's confirm link
  sends        int not null default 0,                           -- "Confirm my place" emails in the current day
  last_sent_at timestamptz,
  welcomed_at  timestamptz                                       -- when the "you're on the waitlist" email went
);
create index if not exists waitlist_created_idx on waitlist (created_at);
alter table waitlist enable row level security;
revoke all on table waitlist from anon, authenticated;

/* Joins, or joins again with the same email: until it's confirmed, the newer answers replace the older ones.
   {send}: whether to email now. At most one email a minute and five a day to an address, whoever types it in. */
create or replace function waitlist_join_service(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w waitlist; em text := lower(p->>'email'); go boolean;
begin
  if not exists (select 1 from waitlist where email = em)
     and (select count(*) from waitlist where created_at > now() - interval '1 hour') >= 500 then
    return jsonb_build_object('busy', true);
  end if;
  insert into waitlist (first_name, email, city, area, source, age_ok, privacy_ok)
  values (p->>'first_name', em, p->>'city', p->>'area', p->>'source', (p->>'age_ok')::boolean, (p->>'privacy_ok')::boolean)
  on conflict (email) do update set first_name = excluded.first_name, city = excluded.city, area = excluded.area, source = excluded.source
    where waitlist.confirmed_at is null;
  select * into w from waitlist where email = em for update;
  if w.last_sent_at < now() - interval '1 day' then w.sends := 0; end if;
  go := w.sends < 5 and (w.last_sent_at is null or w.last_sent_at < now() - interval '1 minute');
  if go then update waitlist set sends = w.sends + 1, last_sent_at = now() where id = w.id; end if;
  return jsonb_build_object('send', go, 'token', w.token, 'first_name', w.first_name);
end $$;

/* An email didn't go out: the next try doesn't have to wait. p_mail: 'confirm' (the first one) or 'welcome'. */
create or replace function waitlist_unsent_service(p_token uuid, p_mail text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_mail = 'welcome' then update waitlist set welcomed_at = null where token = p_token;
  else update waitlist set sends = greatest(sends - 1, 0), last_sent_at = null where token = p_token; end if;
end $$;

/* The link was clicked. {send}: the "you're on the waitlist" email hasn't gone yet (it goes once). */
create or replace function waitlist_confirm_service(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w waitlist;
begin
  select * into w from waitlist where token = p_token for update;
  if w.id is null then return jsonb_build_object('ok', false); end if;
  update waitlist set confirmed_at = coalesce(confirmed_at, now()), welcomed_at = coalesce(welcomed_at, now()) where id = w.id;
  return jsonb_build_object('ok', true, 'first_name', w.first_name, 'email', w.email, 'send', w.welcomed_at is null);
end $$;

/* The dashboard's Waitlist panel and its export. */
create or replace function admin_waitlist(pass text) returns jsonb language plpgsql security definer set search_path = public as $$
declare e text := _admin_err(pass);
begin
  if e is not null then return jsonb_build_object('error', e); end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('first_name', first_name, 'email', email, 'city', city, 'area', area, 'source', source,
                                      'age_ok', age_ok, 'privacy_ok', privacy_ok, 'at', _ms(created_at), 'confirmed', _ms(confirmed_at))
                                    order by created_at desc), '[]') from waitlist);
end $$;

create or replace function log_event(p_session uuid, p_name text, p_props jsonb default '{}') returns void
language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid();
begin
  if p_session is null or coalesce(p_name, '') !~ '^[a-z_]{2,40}$' or pg_column_size(coalesce(p_props, '{}')) > 2000 then return; end if;
  if u is null or not exists (select 1 from profiles where id = u and usage_ok) then return; end if;
  if (select count(*) from events where session_id = p_session and created_at > now() - interval '10 minutes') >= 120 then return; end if;
  if u is null and (select count(*) from events where participant_id is null and created_at > now() - interval '1 hour') >= 1000 then return; end if;
  if u is not null and (select count(*) from events where participant_id = u and created_at > now() - interval '1 hour') >= 600 then return; end if;
  insert into events (id, participant_id, session_id, name, props) values (gen_random_uuid(), u, p_session, p_name, coalesce(p_props, '{}'));
end $$;

create or replace function send_feedback(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare src text := coalesce(nullif(p->>'source', ''), 'landing'); why text := nullif(left(trim(p->>'improve'), 1000), '');
begin
  if not coalesce((p->>'consent_store')::boolean, false) then raise exception 'Please tick the required consent box to send feedback.'; end if;
  if src like 'micro:%' and why is null then raise exception 'Please write a few words first.'; end if;
  if src not like 'micro:%' and p->>'rating' is null then raise exception 'Please pick a rating.'; end if;
  if (select count(*) from feedback where created_at > now() - interval '1 hour') >= 60 then
    raise exception 'A lot of feedback is arriving right now. Please try again in an hour.';
  end if;
  insert into feedback (id, participant_id, rating, liked, improve, would_use, consent_store, consent_quote, consent_contact, consent_version, source)
  values (gen_random_uuid(), auth.uid(), case when src like 'micro:%' then null else (p->>'rating')::int end, nullif(left(trim(p->>'liked'), 1000), ''), why,
          p->>'would_use', true, coalesce((p->>'consent_quote')::boolean, false), coalesce((p->>'consent_contact')::boolean, false),
          left(coalesce(p->>'consent_version', 'v1'), 20), src);
end $$;

create or replace function delete_my_account() returns void language plpgsql security definer set search_path = public as $$
declare u uuid := _uid(); a record;
begin
  if _is_sample(u) then raise exception 'Sample accounts can''t be deleted here'; end if;
  for a in select id from activities where host = u and starts_at > now() loop perform cancel_activity(a.id); end loop;
  for a in select r.act from requests r join activities x on x.id = r.act where r.user_id = u and r.status = 'accepted' and x.starts_at > now() loop
    perform leave_activity(a.act, 'Deleted their account');
  end loop;
  delete from events where participant_id = u;
  update feedback set participant_id = null where participant_id = u;
  delete from auth.users where id = u;
end $$;

create or replace function _before_user_created(event jsonb) returns jsonb language plpgsql as $$
begin
  if coalesce(event->'user'->'app_metadata'->>'provider', '') in ('email', 'phone')
     and coalesce(event->'user'->'user_metadata'->>'age_18', '') <> 'true' then
    return jsonb_build_object('error', jsonb_build_object('http_code', 403,
      'message', 'Overhere is for people aged 18 and over. Please confirm your age to create an account.'));
  end if;
  return '{}'::jsonb;
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like '\_%' or p.proname in ('app_state','save_profile','save_state','post_activity',
             'edit_activity','cancel_activity','request_join','withdraw_request','decide_request','leave_activity','remove_member','send_message','vote',
             'relist_spot','record_attendance','noshow_reply','want_template',
             'rate_activity','report','block_user','unblock_user','add_notification','read_notifications','verify_simulated','set_photo',
             'verify_precheck_service','verify_start_service','verify_finish_service','admin_reviews','admin_decide_review','admin_reports','admin_report_chat','admin_act_report','admin_lift_suspension',
             'admin_waitlist','admin_stats','log_event','send_feedback','delete_my_account','accept_terms','invite_info',
             'verify_alert_claim_service','face_frames_keep_service','otp_guard_check_service','otp_guard_fail_service','otp_guard_ok_service',
             'waitlist_join_service','waitlist_unsent_service','waitlist_confirm_service'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('alter function %s set search_path = public', f.sig);
    if f.proname in ('verify_precheck_service', 'verify_start_service', 'verify_finish_service', 'verify_alert_claim_service',
                     'face_frames_keep_service', 'otp_guard_check_service', 'otp_guard_fail_service', 'otp_guard_ok_service',
                     'waitlist_join_service', 'waitlist_unsent_service', 'waitlist_confirm_service') then
      execute format('grant execute on function %s to service_role', f.sig);       -- Edge Functions only
    elsif f.proname in ('admin_reviews', 'admin_decide_review', 'admin_stats', 'admin_reports', 'admin_report_chat', 'admin_act_report', 'admin_lift_suspension', 'admin_waitlist') then
      execute format('grant execute on function %s to anon, authenticated', f.sig); -- password checked inside
    elsif f.proname in ('log_event', 'send_feedback') then
      execute format('grant execute on function %s to anon, authenticated', f.sig); -- limited inside
    elsif f.proname not like '\_%' then
      execute format('grant execute on function %s to authenticated', f.sig);       -- signed-in people
    end if;
  end loop;
  grant usage on schema public to supabase_auth_admin;
  grant execute on function _before_user_created(jsonb) to supabase_auth_admin;   -- Supabase Auth only
end $$;

create or replace function _on_auth_user_deleted() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from profiles where id = old.id and not is_sample;
  update participants set user_id = null where user_id = old.id;
  delete from events where participant_id = old.id;
  update feedback set participant_id = null where participant_id = old.id;
  return old;
end $$;
revoke all on function _on_auth_user_deleted() from public, anon, authenticated;
drop trigger if exists overhere_user_deleted on auth.users;
create trigger overhere_user_deleted after delete on auth.users for each row execute function _on_auth_user_deleted();

insert into profile_presets (email, data) values
  ('kajal@overhere.test', '{"name":"Kajal","gender":"Woman","dob":"1998-02-02","hood":"Sector 17, Chandigarh","lat":30.74,"lng":76.78,"job":"UX Researcher","bio":"Weekend brunches, indie gigs and the occasional horror movie. Always on time.","ints":["Movies","Cafe / Food","Concerts"],"avail":["Weekday evenings","Late nights"],"emo":"👩🏽‍🔬","kyc":true,"met":18,"shows":18,"hist":[["Sunday brunch club","cafe",5,"Hosted",4.9,6],["Indie night in Sector 26","concerts",16,"Joined",4.7,1],["Horror double bill","movies",31,"Hosted",4.8,4]]}'),
  ('arjun@overhere.test', '{"name":"Arjun","gender":"Man","dob":"1995-09-18","hood":"Sector 17, Chandigarh","lat":30.74,"lng":76.78,"job":"Software Engineer","bio":"Weekend cricket, Friday night movies, always up for street food.","ints":["Movies","Cafe / Food"],"avail":["Weekend days","Weekend evenings"],"emo":"👨🏾‍💻","kyc":true,"met":9,"shows":9,"hist":[["Friday night thriller","movies",8,"Hosted",4.7,4],["Sector 35 food crawl","cafe",22,"Joined",4.5,1]]}'),
  ('neha@overhere.test',  '{"name":"Neha","gender":"Woman","dob":"2001-06-14","hood":"Sector 17, Chandigarh","lat":30.74,"lng":76.78,"job":"","bio":"","ints":["Cafe / Food"],"avail":["Weekend days"],"emo":"👩🏻","kyc":false}')
on conflict (email) do nothing;

create or replace function _sid(n int) returns uuid language sql immutable as $$
  select ('a0000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;

drop function if exists _seed_act(int, text, text, int, timestamptz, text[], text, text, text, int[], interval, int, text, text);
create or replace function _seed_act(p_host int, p_cat text, p_desc text, p_cap int, p_when timestamptz, p_aud text[], p_venue text,
                                     p_cost text, p_hood text, p_members int[], p_period interval, p_total int default null,
                                     p_repeat text default null, p_status text default 'open', p_lat float8 default null, p_lng float8 default null)
returns void language plpgsql as $$
declare nid uuid; m int; i int := 0;
begin
  insert into activities (host, cat, description, cap, starts_at, audience, venue, cost, total, hood, lat, lng, repeat, status, sample_period, created_at)
  values (_sid(p_host), p_cat, p_desc, p_cap, p_when, p_aud, p_venue, p_cost, p_total, p_hood, p_lat, p_lng, p_repeat, p_status, p_period, now() - interval '1 day')
  returning id into nid;
  foreach m in array coalesce(p_members, '{}') loop
    i := i + 1;
    insert into requests (act, user_id, status, created_at) values (nid, _sid(m), 'accepted', now() - interval '3 hours' + i * interval '1 minute');
  end loop;
  if cardinality(coalesce(p_members, '{}')) > 0 then perform _seed_chat(nid); end if;
end $$;
revoke all on function _sid(int) from public, anon, authenticated;
revoke all on function _seed_act(int, text, text, int, timestamptz, text[], text, text, text, int[], interval, int, text, text, float8, float8) from public, anon, authenticated;

do $$
declare D interval := interval '1 day'; W interval := interval '14 days'; S17 text := 'Sector 17, Chandigarh'; wo text[] := array['Woman']; mn text[] := array['Man','Non-binary'];
begin
  if exists (select 1 from profiles where is_sample) then return; end if;

  insert into profiles (id, is_sample, name, dob, gender, hood, lat, lng, job, bio, ints, avail, emo, face, kyc, onboarded, trust_met, trust_shows, hist)
  select _sid(n), true, name, current_date - (age * interval '1 year') - interval '100 days', gender, 'Sector 17, Chandigarh', 30.74, 76.78, job, bio, ints, avail, emo, true, kyc, true, met, shows, hist::jsonb
  from (values
    (1,'Aarav','Man',27,'Designer','Will watch anything with good sound design.','{Movies}'::text[],'{"Weekend evenings","Late nights"}'::text[],'👨🏽‍🎨',true,12,12,'[["Nolan retrospective: Interstellar on IMAX","movies",9,"Hosted",4.9,5],["Filter coffee tasting","cafe",23,"Joined",4.6,4],["Anime night at Elante","movies",41,"Hosted",4.8,6]]'),
    (2,'Meera','Woman',29,'Architect','Coffee snob, jazz fan, always early.','{"Cafe / Food",Concerts}','{"Weekend days"}','👩🏾‍💼',true,21,21,'[["Jazz brunch in Sector 7","cafe",6,"Hosted",5.0,4],["Le Corbusier architecture walk and chai","cafe",19,"Hosted",4.9,7],["Sunday sitar recital","concerts",33,"Joined",4.7,5]]'),
    (3,'Rohan','Man',31,'Developer','Live gigs > streaming. Ask me about my vinyl.','{Concerts}','{"Weekday evenings","Late nights"}','👨🏽‍💻',true,8,7,'[["Vinyl listening session","concerts",12,"Hosted",4.6,5],["Indie night in Sector 26","concerts",27,"Joined",4.3,6],["Late-night dosa run","cafe",52,"Joined",4.5,3]]'),
    (4,'Sara','Woman',25,'Journalist','New in town, collecting good brunch spots.','{"Cafe / Food"}','{"Weekend days"}','👩🏻‍🦱',true,3,3,'[["Brunch spot hunt #3","cafe",8,"Hosted",4.8,3],["Open-mic poetry","concerts",30,"Joined",4.6,5]]'),
    (5,'Kabir','Man',28,'Chef','Cooks all day, so I eat out on my days off.','{Movies,"Cafe / Food"}','{"Late nights"}','👨🏾‍🍳',false,6,5,'[["Street food crawl","cafe",15,"Hosted",4.2,4],["Midnight action double bill","movies",38,"Hosted",3.9,5]]'),
    (6,'Ananya','Woman',26,'Teacher','Board games evangelist.','{"Cafe / Food",Movies}','{"Weekday evenings","Weekend days"}','👩🏽‍🏫',true,17,17,'[["Board game Friday","cafe",4,"Hosted",5.0,8],["Catan tournament","cafe",18,"Hosted",4.9,6],["Documentary and discussion","movies",32,"Hosted",4.8,5]]'),
    (7,'Alex','Non-binary',30,'Musician','Open mics, always.','{Concerts}','{"Weekday evenings","Weekend evenings"}','🧑🏽‍🎤',true,25,24,'[["Open-mic night","concerts",5,"Hosted",4.9,9],["Karaoke, no talent required","concerts",20,"Hosted",4.8,7],["Songwriting circle","concerts",44,"Hosted",4.7,6]]'),
    (8,'Ishaan','Man',24,'Student','Ramen is a personality.','{"Cafe / Food",Movies}','{"Late nights"}','👨🏻‍🎓',true,4,4,'[["Ramen ranking night","cafe",10,"Hosted",4.7,3],["Marvel marathon","movies",36,"Joined",4.4,5]]'),
    (9,'Priya','Woman',27,'Product Manager','Jazz, sunsets and very strong coffee.','{Concerts,"Cafe / Food"}','{"Weekend evenings"}','👩🏽‍💻',true,14,14,'[["Sunset acoustic set","concerts",7,"Hosted",4.9,6],["Jazz on the lawn","concerts",21,"Hosted",5.0,4],["Third-wave coffee crawl","cafe",40,"Joined",4.8,5]]'),
    (10,'Dev','Man',32,'Photographer','Will find the best late-night food in any city.','{"Cafe / Food",Concerts}','{"Late nights"}','🧔🏾',false,9,7,'[["Late-night parantha run","cafe",11,"Hosted",4.1,5],["Night photo walk","cafe",29,"Hosted",3.8,4]]'),
    (11,'Zoya','Woman',24,'Film student','Runs a tiny film club. Subtitles always on.','{Movies}','{"Weekend days","Weekday evenings"}','👩🏻‍🎓',true,11,11,'[["Women''s film club: Qala","movies",7,"Hosted",4.9,5],["Subtitled classics night","movies",28,"Hosted",4.8,4],["Short film festival","movies",47,"Joined",4.7,3]]'),
    (12,'Sam','Non-binary',29,'Copywriter','Crosswords, filter coffee, early mornings.','{"Cafe / Food"}','{"Weekend days"}','🧑🏼',true,2,2,'[["Crossword and coffee","cafe",14,"Hosted",4.8,2]]')
  ) v(n, name, gender, age, job, bio, ints, avail, emo, kyc, met, shows, hist);

  perform _seed_act(9,'concerts','Sunset acoustic set by Sukhna Lake',4,_t_next(18,30),null,'Sukhna Lake, near the boat club','host',S17,null,D,4000);
  perform _seed_act(2,'movies','Catching the 8pm show of the new sci-fi release, chai after',3,_t_next(20),null,'PVR, Elante Mall','split',S17,'{1}',D,1600);
  perform _seed_act(5,'movies','Late-night horror double feature',4,_t_next(22,30),mn,'Elante Mall multiplex','split',S17,null,D,2000);
  perform _seed_act(10,'cafe','Late-night parantha run',3,_t_next(23,45),null,'Sector 35 market','split',S17,'{8}',D,1800);
  perform _seed_act(12,'cafe','Morning filter coffee and the Sunday crossword',2,_t_next(8),null,'Indian Coffee House, Sector 17','own',S17,null,D,null,'weekly');
  perform _seed_act(4,'cafe','Slow brunch. Bring a book or a laptop',4,_t_next(11),wo,'Café in Sector 7 inner market','own',S17,null,D);
  perform _seed_act(11,'movies','Women''s film club: Punjabi short films and discussion',4,_t_next(16),wo,'Punjab Kala Bhawan, Sector 16','own',S17,'{9}',D);
  perform _seed_act(6,'cafe','Board games and coffee, beginners welcome',5,_t_next(15),null,'Board game café, Sector 8','own',S17,'{2,7,1}',D);
  perform _seed_act(3,'concerts','Indie band live set, got spare spots',2,_t_next(21),null,'Live music bar, Sector 26','own',S17,null,D);
  perform _seed_act(7,'concerts','Karaoke night, no talent required',6,_t_next(21,30),null,'Karaoke bar, Sector 26','split',S17,'{1,4,6,8,3}',D,2400);
  perform _seed_act(1,'movies','Re-release of a 90s classic, popcorn on me',4,_t_next(19),null,'Piccadily Square, Sector 34','own',S17,null,D,1200);
  perform _seed_act(8,'cafe','Momos crawl through the Sector 15 market',4,_t_next(18),null,'Sector 15 market','split',S17,'{5}',D,1000);
  perform _seed_act(2,'concerts','Sufi night on the Kala Bhawan lawns',3,_t_next(19,30),null,'Punjab Kala Bhawan, Sector 16','own',S17,null,D);
  perform _seed_act(12,'cafe','Morning chai and a walk in Leisure Valley',3,_t_next(7,30),null,'Leisure Valley, Sector 10','own',S17,null,D);
  perform _seed_act(4,'cafe','Book swap over cold coffee',5,_t_next(17),null,'Café, Sector 9 market','own',S17,'{6}',D);
  perform _seed_act(10,'cafe','Midnight Maggi and chai at the dhaba',4,_t_next(0,30),null,'Dhaba, Sector 22','split',S17,'{8}',D,600);

  perform _seed_act(5,'concerts','Rock night, local bands',4,_t_at(7,19),null,'Music café, Sector 7','own','Sector 7',null,W);
  perform _seed_act(6,'cafe','Tea tasting flight',3,_t_at(6,17),null,'Tea room, Sector 22 market','split','Sector 22',null,W,900);
  perform _seed_act(11,'movies','Anime movie night, subtitles on',5,_t_at(7,18,30),null,'Government Museum auditorium, Sector 10','own',S17,null,W);
  perform _seed_act(3,'concerts','Vinyl listening evening, bring a record',4,_t_at(8,20,30),null,'Record store café, Sector 26','own',S17,'{1}',W);
  perform _seed_act(7,'concerts','Retro Bollywood karaoke',6,_t_at(7,21),null,'Karaoke bar, Sector 26','split',S17,'{9,2}',W,3000);
  perform _seed_act(6,'cafe','Pictionary and pizza, beginners welcome',6,_t_at(8,14),null,'Board game café, Sector 8','split',S17,'{12}',W,1800);
  perform _seed_act(12,'cafe','Sunrise walk around Sukhna Lake, then breakfast',4,_t_at(3,6,30),null,'Sukhna Lake, main gate','own',S17,'{6}',W);
  perform _seed_act(8,'cafe','Trying the new ramen place',3,_t_at(3,13),null,'Ramen bar, Sector 9','split',S17,'{5,3}',W,2400);
  perform _seed_act(7,'concerts','Open-mic night, come cheer for friends',6,_t_at(3,20),null,'Open-mic café, Sector 15','own',S17,null,W);
  perform _seed_act(1,'movies','Classic film re-run matinee',4,_t_at(4,11),null,'Government Museum auditorium, Sector 10','split',S17,null,W,1000);
  perform _seed_act(9,'concerts','Jazz night on the lawn, table for 4',4,_t_at(4,21),wo,'Leisure Valley lawns','host',S17,'{2}',W,3200);
  perform _seed_act(3,'cafe','Sketching at the Rock Garden, coffee after',3,_t_at(5,16),null,'Rock Garden, Sector 1','own',S17,null,W);
  perform _seed_act(11,'movies','Punjabi film screening, post-film chai',5,_t_at(5,19,30),null,'Tagore Theatre, Sector 18','own',S17,'{4}',W);
  perform _seed_act(10,'concerts','Techno night, leaving early is allowed',3,_t_at(6,22,30),null,'Club in Sector 26','own',S17,null,W);
  perform _seed_act(4,'cafe','Pancake brunch, then a walk in the Rose Garden',4,_t_at(7,10),null,'Rose Garden, Sector 16','split',S17,null,W,2000);
  perform _seed_act(6,'movies','Documentary night and discussion',3,_t_at(8,18),null,'Panjab University, Sector 14','own',S17,null,W);
  perform _seed_act(5,'movies','Midnight show of the big release',4,_t_at(9,23,45),mn,'Elante Mall multiplex','split',S17,null,W,1600);
  perform _seed_act(2,'cafe','Dessert crawl: three places, one evening',3,_t_at(10,19),null,'Starts at Sector 17 Plaza','split',S17,'{6,9,4}',W,1500,null,'full');
  perform _seed_act(9,'concerts','Carnatic classical evening',4,_t_at(3,18,30),null,'Tagore Theatre, Sector 18','own',S17,null,W);
  perform _seed_act(5,'cafe','Cook-along: butter chicken from scratch',4,_t_at(4,17),null,'Community kitchen, Sector 22','split',S17,'{8}',W,2000);
  perform _seed_act(1,'movies','Outdoor movie on the lawns, bring a blanket',6,_t_at(5,20),null,'Leisure Valley lawns','own',S17,'{6,11}',W);
  perform _seed_act(2,'cafe','Sector 17 architecture walk, coffee after',5,_t_at(6,9,30),null,'Sector 17 Plaza fountain','own',S17,null,W);
  perform _seed_act(7,'concerts','Songwriting circle, bring a half-finished song',5,_t_at(6,16),null,'Open-mic café, Sector 15','own',S17,'{3}',W);
  perform _seed_act(11,'movies','Satyajit Ray double bill',4,_t_at(7,15),null,'Panjab University, Sector 14','own',S17,null,W);
  perform _seed_act(4,'cafe','Rose Garden picnic, everyone brings one dish',6,_t_at(8,12),null,'Rose Garden, Sector 16','own',S17,'{12}',W);
  perform _seed_act(3,'concerts','Punjabi folk night with live dhol',4,_t_at(9,20,30),null,'Music café, Sector 26','split',S17,null,W,1600);
  perform _seed_act(8,'cafe','Chole bhature taste test, four stops',3,_t_at(11,11),null,'Sector 22 market','split',S17,null,W,900);
  perform _seed_act(10,'movies','Horror marathon, lights off',4,_t_at(12,22),null,'Elante Mall multiplex','split',S17,null,W,1600);
  perform _seed_act(8,'movies','Sunday matinee at Elante',4,_t_at(4,14),null,'PVR, Elante Mall','split','Sector 7',null,W,1200);
  perform _seed_act(9,'cafe','Picnic at Sukhna Lake, bring one snack',6,_t_at(5,12),null,'Sukhna Lake lawns','own','Sector 7','{2}',W);
  perform _seed_act(3,'concerts','Le Corbusier heritage walk and a sitar recital',4,_t_at(6,17),null,'Capitol Complex, Sector 1','own','Sector 22',null,W);
end $$;
update activities set cost = 'own' where host = _sid(1) and description = 'Re-release of a 90s classic, popcorn on me' and cost = 'host';
update activities set description = 'Trying the new ramen place' where description = 'Trying the new ramen place (only 1 spot left)';
update messages set body = 'Sample plan: these messages are examples, and nobody will actually be there.', sender = null, sys = true
where body = 'Let us meet 15 min before at the entrance.' and act in (select a.id from activities a join profiles p on p.id = a.host where p.is_sample);
update activities set starts_at = _t_at(7,19,0), sample_period = interval '14 days' where host = _sid(5) and description = 'Rock night, local bands' and sample_period = interval '1 day';
update activities set starts_at = _t_at(6,17,0), sample_period = interval '14 days' where host = _sid(6) and description = 'Tea tasting flight' and sample_period = interval '1 day';
update activities set starts_at = _t_at(7,18,30), sample_period = interval '14 days' where host = _sid(11) and description = 'Anime movie night, subtitles on' and sample_period = interval '1 day';
update activities set starts_at = _t_at(8,20,30), sample_period = interval '14 days' where host = _sid(3) and description = 'Vinyl listening evening, bring a record' and sample_period = interval '1 day';
update activities set starts_at = _t_at(7,21,0), sample_period = interval '14 days' where host = _sid(7) and description = 'Retro Bollywood karaoke' and sample_period = interval '1 day';
update activities set starts_at = _t_at(8,14,0), sample_period = interval '14 days' where host = _sid(6) and description = 'Pictionary and pizza, beginners welcome' and sample_period = interval '1 day';

create or replace function _seed_host(n int, p_hood text, p_lat float8, p_lng float8, p_name text, p_gender text, p_age int,
                                      p_job text, p_bio text, p_ints text[], p_avail text[], p_emo text, p_met int, p_hist text)
returns void language sql as $$
  insert into profiles (id, is_sample, name, dob, gender, hood, lat, lng, job, bio, ints, avail, emo, face, kyc, onboarded, trust_met, trust_shows, hist)
  values (_sid(n), true, p_name, current_date - (p_age * interval '1 year') - interval '100 days', p_gender, p_hood, p_lat, p_lng,
          p_job, p_bio, p_ints, p_avail, p_emo, true, true, true, p_met, p_met, p_hist::jsonb)
  on conflict (id) do nothing $$;
revoke all on function _seed_host(int, text, float8, float8, text, text, int, text, text, text[], text[], text, int, text) from public, anon, authenticated;

do $$
declare D interval := interval '1 day'; W interval := interval '14 days'; wo text[] := array['Woman']; mn text[] := array['Man','Non-binary']; H text;
  F text[] := '{"Cafe / Food"}'; M text[] := '{Movies}'; C text[] := '{Concerts}'; FM text[] := '{"Cafe / Food",Movies}'; FC text[] := '{"Cafe / Food",Concerts}';
  WD text[] := '{"Weekend days"}'; WE text[] := '{"Weekday evenings","Weekend evenings"}'; LN text[] := '{"Late nights"}';
begin
  if not exists (select 1 from profiles where id = _sid(101)) then
    H := 'Delhi NCR';
    perform _seed_host(101,H,28.61,77.21,'Aditi','Woman',28,'Content strategist','Old Delhi food, weekend baithaks and too many bookshops.',F,WD,'👩🏽‍💼',14,'[["Chandni Chowk food walk","cafe",9,"Hosted",4.9,5]]');
    perform _seed_host(102,H,28.47,77.07,'Karan','Man',31,'Consultant','Gurugram on weekdays, Hauz Khas on weekends.',FM,WE,'👨🏽‍💼',9,'[["Cyber Hub dinner","cafe",12,"Hosted",4.6,4]]');
    perform _seed_host(103,H,28.57,77.20,'Nikhil','Man',29,'Sound engineer','Gigs, vinyl and the occasional ghazal night.',C,LN,'🧔🏽',11,'[["Qawwali at Nizamuddin","concerts",15,"Hosted",4.8,4]]');
    perform _seed_host(104,H,28.59,77.22,'Tanya','Woman',33,'Doctor','Early walks in Lodhi Garden and long brunches after.',F,WD,'👩🏻‍⚕️',16,'[["Lodhi Garden walk","cafe",6,"Hosted",5.0,4]]');
    perform _seed_host(105,H,28.53,77.21,'Rhea','Woman',26,'Film critic','Subtitles on, phones off.',M,WE,'👩🏾',7,'[["Film club at IHC","movies",20,"Hosted",4.7,5]]');
    perform _seed_host(106,H,28.57,77.32,'Jay','Non-binary',27,'Illustrator','Board games, sketchbooks and Noida street food.',FM,WE,'🧑🏽‍🎨',8,'[["Board game night","cafe",10,"Hosted",4.8,6]]');
    perform _seed_act(101,'cafe','Paranthe Wali Gali breakfast, then a Chandni Chowk walk',4,_t_next(9),null,'Paranthe Wali Gali, Chandni Chowk','own',H,'{102}',D,p_lat=>28.6562,p_lng=>77.2303);
    perform _seed_act(104,'cafe','Morning walk in Lodhi Garden, chai after',4,_t_next(7),null,'Lodhi Garden, main gate','own',H,null,D,p_lat=>28.5931,p_lng=>77.2197);
    perform _seed_act(102,'cafe','Sunset at Hauz Khas lake, then a rooftop café',4,_t_next(18),null,'Hauz Khas Village','split',H,'{103}',D,2000,p_lat=>28.5535,p_lng=>77.1940);
    perform _seed_act(105,'movies','Evening show of the new thriller',3,_t_next(20,30),null,'PVR, Select Citywalk, Saket','split',H,null,D,1500,p_lat=>28.5286,p_lng=>77.2190);
    perform _seed_act(103,'concerts','Jazz at The Piano Man, table for four',4,_t_next(21),null,'The Piano Man, Safdarjung Enclave','own',H,null,D,p_lat=>28.5655,p_lng=>77.1960);
    perform _seed_act(106,'cafe','Board game night, beginners welcome',5,_t_next(19),null,'Board game café, Sector 18, Noida','own',H,'{101,105}',D,p_lat=>28.5700,p_lng=>77.3240);
    perform _seed_act(102,'cafe','After-work dinner at Cyber Hub',4,_t_next(20),null,'Cyber Hub, DLF Cyber City, Gurugram','split',H,'{104}',D,3200,p_lat=>28.4950,p_lng=>77.0890);
    perform _seed_act(106,'cafe','Momos and chai in the Sector 18 market',3,_t_next(17,30),null,'Sector 18 market, Noida','split',H,null,D,600,p_lat=>28.5705,p_lng=>77.3218);
    perform _seed_act(104,'concerts','Open-mic night in Gurugram, come cheer',6,_t_next(20,30),null,'Open-mic café, Sector 29, Gurugram','own',H,null,D,p_lat=>28.4695,p_lng=>77.0630);
    perform _seed_act(105,'movies','Film club at India Habitat Centre, discussion after',5,_t_at(4,18,30),null,'India Habitat Centre, Lodhi Road','own',H,'{103}',W,p_lat=>28.5895,p_lng=>77.2250);
    perform _seed_act(103,'concerts','Hindustani classical evening',4,_t_at(6,19),null,'India International Centre, Lodhi Estate','own',H,null,W,p_lat=>28.5925,p_lng=>77.2230);
    perform _seed_act(101,'cafe','Bookshop crawl in Khan Market, coffee after',4,_t_at(3,16),null,'Khan Market','own',H,null,W,p_lat=>28.6003,p_lng=>77.2270);
    perform _seed_act(104,'cafe','Picnic at Sunder Nursery, everyone brings one dish',6,_t_at(5,12),wo,'Sunder Nursery, Nizamuddin','own',H,'{101}',W,p_lat=>28.5935,p_lng=>77.2440);
    perform _seed_act(102,'movies','Weekend blockbuster at Mall of India',4,_t_at(7,15),null,'PVR, DLF Mall of India, Noida','split',H,null,W,1600,p_lat=>28.5672,p_lng=>77.3210);
    perform _seed_act(106,'cafe','Mehrauli heritage walk, then brunch',5,_t_at(8,8,30),null,'Mehrauli Archaeological Park','own',H,null,W,p_lat=>28.5245,p_lng=>77.1855);
    perform _seed_act(103,'concerts','Qawwali evening at Nizamuddin',4,_t_at(9,18,30),null,'Hazrat Nizamuddin Dargah','own',H,null,W,p_lat=>28.5913,p_lng=>77.2425);
  end if;

  if not exists (select 1 from profiles where id = _sid(201)) then
    H := 'Mumbai';
    perform _seed_host(201,H,19.06,72.83,'Anika','Woman',29,'Ad film producer','Sea-facing chai, late shows, long walks on Carter Road.',FM,WE,'👩🏽',13,'[["Carter Road sunset walk","cafe",8,"Hosted",4.9,4]]');
    perform _seed_host(202,H,19.02,72.84,'Vikram','Man',32,'Banker','Weekday grind, weekend vada pav hunts.',F,WD,'👨🏽‍💼',10,'[["Dadar vada pav crawl","cafe",14,"Hosted",4.7,3]]');
    perform _seed_host(203,H,18.93,72.83,'Farah','Woman',30,'Architect','Kala Ghoda walks and Irani cafés.',F,WD,'👩🏾‍🎨',18,'[["Irani café breakfast","cafe",11,"Hosted",4.9,4]]');
    perform _seed_host(204,H,19.07,72.84,'Siddharth','Man',28,'Musician','Plays in two bands and hosts one open mic.',C,LN,'👨🏻‍🎤',21,'[["Open-mic night","concerts",7,"Hosted",4.8,7]]');
    perform _seed_host(205,H,19.13,72.83,'Neel','Non-binary',26,'Game designer','Board games and bad puns.',FM,WE,'🧑🏻‍💻',6,'[["Board games in Andheri","cafe",9,"Hosted",4.8,5]]');
    perform _seed_host(206,H,18.93,72.82,'Pooja','Woman',27,'Journalist','Films at NCPA, jazz after.',FC,WE,'👩🏻‍💼',12,'[["Jazz evening at NCPA","concerts",16,"Hosted",4.9,4]]');
    perform _seed_act(201,'cafe','Sunset walk on Carter Road, cutting chai after',4,_t_next(18),null,'Carter Road promenade, Bandra','own',H,'{206}',D,p_lat=>19.0650,p_lng=>72.8225);
    perform _seed_act(202,'cafe','Vada pav crawl through Dadar',3,_t_next(17),null,'Dadar West, near the station','split',H,null,D,300,p_lat=>19.0190,p_lng=>72.8430);
    perform _seed_act(203,'cafe','Irani café breakfast and a Kala Ghoda walk',4,_t_next(9),null,'Kala Ghoda, Fort','own',H,'{201}',D,p_lat=>18.9290,p_lng=>72.8315);
    perform _seed_act(206,'movies','Evening show at Phoenix Palladium',4,_t_next(20,30),null,'PVR, Phoenix Palladium, Lower Parel','split',H,null,D,1800,p_lat=>18.9947,p_lng=>72.8255);
    perform _seed_act(204,'concerts','Open-mic night at The Habitat, Khar',6,_t_next(21),null,'The Habitat, Khar West','own',H,'{205}',D,p_lat=>19.0700,p_lng=>72.8370);
    perform _seed_act(205,'cafe','Board games in Andheri, beginners welcome',5,_t_next(19),null,'Board game café, Andheri West','own',H,'{202,206}',D,p_lat=>19.1360,p_lng=>72.8290);
    perform _seed_act(202,'cafe','Marine Drive stroll and late-night ice cream',4,_t_next(21,30),null,'Marine Drive, near NCPA','own',H,null,D,p_lat=>18.9440,p_lng=>72.8230);
    perform _seed_act(204,'concerts','Indie gig at antiSOCIAL, got spare spots',3,_t_next(22),null,'antiSOCIAL, Khar West','own',H,null,D,p_lat=>19.0710,p_lng=>72.8360);
    perform _seed_act(201,'cafe','Coffee at Prithvi Café before the evening play',4,_t_next(18,30),wo,'Prithvi Theatre, Juhu','own',H,'{203}',D,p_lat=>19.1060,p_lng=>72.8260);
    perform _seed_act(206,'concerts','Jazz evening at NCPA',4,_t_at(4,19),null,'NCPA, Nariman Point','own',H,null,W,p_lat=>18.9255,p_lng=>72.8200);
    perform _seed_act(202,'cafe','Street food walk on Mohammed Ali Road',4,_t_at(5,20),mn,'Mohammed Ali Road, near Minara Masjid','split',H,null,W,800,p_lat=>18.9570,p_lng=>72.8330);
    perform _seed_act(203,'cafe','Sunday brunch at Leopold Café, Colaba',4,_t_at(6,11),null,'Leopold Café, Colaba Causeway','split',H,'{205}',W,2400,p_lat=>18.9227,p_lng=>72.8317);
    perform _seed_act(205,'movies','Late-night movie at Infiniti Mall',3,_t_at(3,22,30),null,'PVR Icon, Infiniti Mall, Andheri West','split',H,null,W,1400,p_lat=>19.1415,p_lng=>72.8317);
    perform _seed_act(201,'cafe','Sunrise walk around Powai Lake, then breakfast',4,_t_at(7,6,30),null,'Powai Lake promenade','own',H,null,W,p_lat=>19.1270,p_lng=>72.9050);
    perform _seed_act(206,'movies','Short film club in Versova, discussion after',5,_t_at(8,19),null,'Café in Versova, Andheri West','own',H,'{203}',W,p_lat=>19.1320,p_lng=>72.8150);
    perform _seed_act(204,'concerts','Retro Bollywood karaoke night',6,_t_at(9,21),null,'Karaoke bar, Lower Parel','split',H,'{202,201}',W,3000,p_lat=>19.0000,p_lng=>72.8270);
  end if;

  if not exists (select 1 from profiles where id = _sid(301)) then
    H := 'Pune';
    perform _seed_host(301,H,18.51,73.85,'Gauri','Woman',27,'Data analyst','Misal, monsoon treks and Marathi theatre.',F,WD,'👩🏽‍💻',11,'[["Misal pav breakfast","cafe",8,"Hosted",4.8,3]]');
    perform _seed_host(302,H,18.56,73.79,'Aditya','Man',30,'Mechanical engineer','Sinhagad at sunrise, board games at sunset.',F,WD,'👨🏽‍🔧',15,'[["Sinhagad sunrise trek","cafe",13,"Hosted",4.9,5]]');
    perform _seed_host(303,H,18.52,73.83,'Mira','Woman',23,'Student','Film archive regular.',M,WE,'👩🏻‍🎓',5,'[["Classic film night","movies",10,"Hosted",4.7,4]]');
    perform _seed_host(304,H,18.54,73.90,'Rahul','Man',29,'Drummer','Koregaon Park gigs every Friday.',C,LN,'👨🏾‍🎤',19,'[["Live band night","concerts",6,"Hosted",4.8,4]]');
    perform _seed_host(305,H,18.55,73.90,'Sneha','Woman',31,'HR manager','Brunch planner in chief.',F,WD,'👩🏽‍💼',12,'[["Kalyani Nagar brunch","cafe",9,"Hosted",4.9,4]]');
    perform _seed_host(306,H,18.53,73.78,'Kiran','Non-binary',28,'UX writer','Birdwatching, filter coffee and quiet cafés.',F,WD,'🧑🏽',7,'[["Pashan Lake birdwatch","cafe",17,"Hosted",4.8,3]]');
    perform _seed_act(301,'cafe','Misal pav breakfast at Bedekar',3,_t_next(9),null,'Bedekar Misal, Narayan Peth','own',H,null,D,p_lat=>18.5140,p_lng=>73.8490);
    perform _seed_act(306,'cafe','Filter coffee and a chat at Vaishali',4,_t_next(17),null,'Vaishali, FC Road','own',H,'{303}',D,p_lat=>18.5200,p_lng=>73.8410);
    perform _seed_act(302,'cafe','Morning walk up Vetal Tekdi, chai at the top',4,_t_next(6,30),null,'Vetal Tekdi, Law College Road entry','own',H,null,D,p_lat=>18.5260,p_lng=>73.8210);
    perform _seed_act(304,'concerts','Live band at High Spirits, Koregaon Park',4,_t_next(21),null,'High Spirits Café, Koregaon Park','own',H,'{305}',D,p_lat=>18.5387,p_lng=>73.8990);
    perform _seed_act(303,'movies','Evening show at Phoenix Marketcity',3,_t_next(20),null,'PVR, Phoenix Marketcity, Viman Nagar','split',H,null,D,1200,p_lat=>18.5620,p_lng=>73.9167);
    perform _seed_act(302,'cafe','Board games in Baner, beginners welcome',5,_t_next(19),null,'Board game café, Baner','own',H,'{306,301}',D,p_lat=>18.5590,p_lng=>73.7868);
    perform _seed_act(305,'cafe','Café hop in Koregaon Park',4,_t_next(16),wo,'Lane 7, Koregaon Park','split',H,null,D,1500,p_lat=>18.5362,p_lng=>73.8940);
    perform _seed_act(304,'concerts','Open-mic night in Kothrud',6,_t_next(20,30),null,'Open-mic café, Kothrud','own',H,null,D,p_lat=>18.5074,p_lng=>73.8077);
    perform _seed_act(301,'cafe','Street food on Laxmi Road',4,_t_next(18,30),null,'Laxmi Road, near Tulshibaug','split',H,'{302}',D,500,p_lat=>18.5160,p_lng=>73.8560);
    perform _seed_act(302,'cafe','Sunrise trek up Sinhagad, kanda bhaji at the top',5,_t_at(5,5,30),null,'Sinhagad Fort, base village','split',H,'{304}',W,600,p_lat=>18.3664,p_lng=>73.7556);
    perform _seed_act(303,'movies','Classic film at the National Film Archive',4,_t_at(4,18),null,'National Film Archive of India, Law College Road','own',H,null,W,p_lat=>18.5170,p_lng=>73.8290);
    perform _seed_act(306,'cafe','Birdwatching at Pashan Lake, coffee after',4,_t_at(6,7),null,'Pashan Lake','own',H,null,W,p_lat=>18.5360,p_lng=>73.7790);
    perform _seed_act(305,'cafe','Sunday brunch in Kalyani Nagar',4,_t_at(7,11),null,'Café in Kalyani Nagar','split',H,'{303}',W,2000,p_lat=>18.5480,p_lng=>73.9010);
    perform _seed_act(304,'concerts','Jazz night in Viman Nagar',4,_t_at(3,21),null,'Live music bar, Viman Nagar','own',H,null,W,p_lat=>18.5679,p_lng=>73.9143);
    perform _seed_act(301,'cafe','Walk around Aga Khan Palace, chai after',4,_t_at(8,10),null,'Aga Khan Palace, Kalyani Nagar','own',H,null,W,p_lat=>18.5523,p_lng=>73.9015);
    perform _seed_act(303,'movies','Marathi film night, discussion over chai',4,_t_at(9,19),null,'INOX, Bund Garden Road','split',H,null,W,1000,p_lat=>18.5340,p_lng=>73.8800);
  end if;

  if not exists (select 1 from profiles where id = _sid(401)) then
    H := 'Bengaluru';
    perform _seed_host(401,H,12.97,77.64,'Divya','Woman',28,'Software engineer','Filter coffee purist and weekend gig-goer.',FC,WE,'👩🏽‍💻',14,'[["Church Street book browse","cafe",9,"Hosted",4.8,4]]');
    perform _seed_host(402,H,12.98,77.60,'Varun','Man',30,'Product designer','Brewery hopper, Cubbon Park runner.',FM,WE,'👨🏻‍🎨',12,'[["Cubbon Park run","cafe",7,"Hosted",4.9,5]]');
    perform _seed_host(403,H,13.00,77.57,'Lakshmi','Woman',32,'Researcher','Carnatic concerts and Kannada cinema.',FC,WE,'👩🏾‍🔬',17,'[["Carnatic evening","concerts",14,"Hosted",5.0,4]]');
    perform _seed_host(404,H,12.91,77.65,'Nitin','Man',33,'Startup founder','Always up for a board game night.',F,WE,'👨🏽‍💻',8,'[["Board game night","cafe",11,"Hosted",4.7,6]]');
    perform _seed_host(405,H,12.95,77.58,'Shreya','Woman',26,'Teacher','Lalbagh walks and dosa breakfasts.',F,WD,'👩🏻‍🏫',10,'[["Lalbagh morning walk","cafe",12,"Hosted",4.9,4]]');
    perform _seed_host(406,H,12.93,77.62,'Robin','Non-binary',27,'Bassist','Indie gigs, open mics, late-night dosas.',C,LN,'🧑🏾‍🎤',20,'[["Open-mic night","concerts",5,"Hosted",4.8,7]]');
    perform _seed_act(405,'cafe','Filter coffee at Brahmin''s Coffee Bar',3,_t_next(8),null,'Brahmin''s Coffee Bar, Basavanagudi','own',H,null,D,p_lat=>12.9540,p_lng=>77.5690);
    perform _seed_act(402,'cafe','Morning run in Cubbon Park, breakfast after',4,_t_next(6,30),null,'Cubbon Park, Queen''s statue gate','own',H,'{404}',D,p_lat=>12.9763,p_lng=>77.5929);
    perform _seed_act(402,'cafe','Craft beer and pizza at Toit',4,_t_next(20),null,'Toit, 100 Feet Road, Indiranagar','split',H,'{401}',D,3200,p_lat=>12.9790,p_lng=>77.6408);
    perform _seed_act(406,'concerts','Open-mic night in Koramangala',6,_t_next(20,30),null,'Open-mic café, Koramangala 5th Block','own',H,null,D,p_lat=>12.9340,p_lng=>77.6230);
    perform _seed_act(401,'movies','Evening show at Forum Mall',3,_t_next(21),null,'PVR, Forum Mall, Koramangala','split',H,null,D,1200,p_lat=>12.9345,p_lng=>77.6112);
    perform _seed_act(404,'cafe','Board games in HSR Layout, beginners welcome',5,_t_next(19),null,'Board game café, HSR Layout','own',H,'{405,406}',D,p_lat=>12.9116,p_lng=>77.6474);
    perform _seed_act(405,'cafe','Dosas and snacks on VV Puram food street',4,_t_next(19,30),null,'VV Puram food street','split',H,null,D,500,p_lat=>12.9480,p_lng=>77.5740);
    perform _seed_act(406,'concerts','Indie band live at Hard Rock Café',4,_t_next(21,30),null,'Hard Rock Café, St Marks Road','own',H,null,D,p_lat=>12.9740,p_lng=>77.6010);
    perform _seed_act(401,'cafe','Book browsing on Church Street, coffee after',4,_t_next(17),wo,'Blossom Book House, Church Street','own',H,'{403}',D,p_lat=>12.9750,p_lng=>77.6050);
    perform _seed_act(403,'concerts','Carnatic classical evening in Malleshwaram',4,_t_at(4,18,30),null,'Concert hall, Malleshwaram','own',H,null,W,p_lat=>13.0035,p_lng=>77.5700);
    perform _seed_act(405,'cafe','Lalbagh morning walk, then breakfast',5,_t_at(5,7),null,'Lalbagh Botanical Garden, main gate','own',H,'{402}',W,p_lat=>12.9507,p_lng=>77.5848);
    perform _seed_act(403,'movies','Kannada film club, discussion over coffee',4,_t_at(6,18),null,'Café in Jayanagar 4th Block','own',H,null,W,p_lat=>12.9250,p_lng=>77.5830);
    perform _seed_act(404,'cafe','Sunset walk around Ulsoor Lake',4,_t_at(3,17,30),null,'Ulsoor Lake, boat club side','own',H,null,W,p_lat=>12.9830,p_lng=>77.6200);
    perform _seed_act(402,'movies','Weekend blockbuster at Orion Mall',4,_t_at(7,15),null,'PVR, Orion Mall, Rajajinagar','split',H,null,W,1400,p_lat=>13.0110,p_lng=>77.5550);
    perform _seed_act(406,'concerts','Jazz evening in Indiranagar',4,_t_at(8,21),null,'Live music bar, Indiranagar','own',H,'{401}',W,p_lat=>12.9719,p_lng=>77.6412);
    perform _seed_act(401,'cafe','Sunday brunch in Whitefield',4,_t_at(9,11),null,'Phoenix Marketcity, Whitefield','split',H,null,W,2000,p_lat=>12.9975,p_lng=>77.6960);
  end if;

  if not exists (select 1 from profiles where id = _sid(501)) then
    H := 'Hyderabad';
    perform _seed_host(501,H,17.36,78.47,'Sana','Woman',28,'Pharmacist','Irani chai at Nimrah and endless biryani debates.',F,WE,'👩🏽',13,'[["Irani chai by the Charminar","cafe",8,"Hosted",4.9,4]]');
    perform _seed_host(502,H,17.44,78.36,'Rohit','Man',30,'Cloud engineer','Gachibowli weekdays, Old City weekends.',FM,LN,'👨🏽‍💻',9,'[["Biryani night","cafe",12,"Hosted",4.7,4]]');
    perform _seed_host(503,H,17.42,78.44,'Harika','Woman',26,'Dancer','Lamakaan regular.',C,WE,'👩🏾‍🎤',16,'[["Open mic at Lamakaan","concerts",6,"Hosted",4.8,6]]');
    perform _seed_host(504,H,17.39,78.47,'Imran','Man',34,'Photographer','Heritage walks and golden hour.',F,WD,'👨🏾',18,'[["Old City photo walk","cafe",15,"Hosted",4.9,5]]');
    perform _seed_host(505,H,17.43,78.40,'Deepa','Woman',29,'Analyst','Board games and brunch.',F,WD,'👩🏻‍💼',8,'[["Board games in Gachibowli","cafe",10,"Hosted",4.8,5]]');
    perform _seed_host(506,H,17.41,78.45,'Ash','Non-binary',24,'Film student','Telugu cinema, first day first show.',M,LN,'🧑🏻‍🎓',6,'[["First day first show","movies",9,"Hosted",4.7,4]]');
    perform _seed_act(501,'cafe','Irani chai and Osmania biscuits by the Charminar',4,_t_next(17),null,'Nimrah Café, Charminar','own',H,'{504}',D,p_lat=>17.3616,p_lng=>78.4747);
    perform _seed_act(502,'cafe','Biryani night at Paradise',4,_t_next(20),null,'Paradise, MG Road, Secunderabad','split',H,null,D,1600,p_lat=>17.4431,p_lng=>78.4867);
    perform _seed_act(504,'cafe','Sunset walk on Necklace Road',4,_t_next(18),null,'Necklace Road, near Sanjeevaiah Park','own',H,null,D,p_lat=>17.4239,p_lng=>78.4738);
    perform _seed_act(506,'movies','First day first show at Prasads',4,_t_next(21),null,'Prasads Multiplex, Necklace Road','split',H,'{502}',D,1200,p_lat=>17.4129,p_lng=>78.4666);
    perform _seed_act(503,'concerts','Open-mic night at Lamakaan',6,_t_next(19,30),null,'Lamakaan, Banjara Hills','own',H,'{505}',D,p_lat=>17.4210,p_lng=>78.4390);
    perform _seed_act(505,'cafe','Board games in Gachibowli, beginners welcome',5,_t_next(19),null,'Board game café, Gachibowli','own',H,'{506,502}',D,p_lat=>17.4430,p_lng=>78.3570);
    perform _seed_act(502,'movies','Late show at AMB Cinemas',3,_t_next(22),null,'AMB Cinemas, Gachibowli','split',H,null,D,1000,p_lat=>17.4400,p_lng=>78.3480);
    perform _seed_act(505,'cafe','South Indian breakfast at Chutneys',3,_t_next(8,30),wo,'Chutneys, Banjara Hills','own',H,null,D,p_lat=>17.4180,p_lng=>78.4440);
    perform _seed_act(503,'concerts','Live band at a Gachibowli brewery',4,_t_next(21),null,'Brewery, Gachibowli','own',H,null,D,p_lat=>17.4380,p_lng=>78.3620);
    perform _seed_act(504,'cafe','Old City heritage walk, then breakfast',5,_t_at(4,7),null,'Charminar, east side','own',H,'{501}',W,p_lat=>17.3610,p_lng=>78.4760);
    perform _seed_act(504,'concerts','Sound and light show at Golconda Fort',4,_t_at(5,18,30),null,'Golconda Fort','own',H,null,W,p_lat=>17.3833,p_lng=>78.4011);
    perform _seed_act(501,'cafe','Morning walk in KBR Park',4,_t_at(3,6,30),null,'KBR National Park, main gate','own',H,null,W,p_lat=>17.4239,p_lng=>78.4219);
    perform _seed_act(506,'movies','Telugu film club, discussion over chai',4,_t_at(6,18),null,'Café in Banjara Hills','own',H,'{503}',W,p_lat=>17.4150,p_lng=>78.4480);
    perform _seed_act(505,'cafe','Crafts and snacks at Shilparamam',4,_t_at(7,16),null,'Shilparamam, Madhapur','split',H,null,W,600,p_lat=>17.4526,p_lng=>78.3810);
    perform _seed_act(502,'cafe','Sunset at Durgam Cheruvu, dinner after',4,_t_at(8,17,30),null,'Durgam Cheruvu cable bridge','split',H,null,W,1600,p_lat=>17.4300,p_lng=>78.3890);
    perform _seed_act(503,'concerts','Qawwali night in the Old City',4,_t_at(9,20),null,'Heritage hall, Old City','own',H,null,W,p_lat=>17.3650,p_lng=>78.4750);
  end if;

  if not exists (select 1 from profiles where id = _sid(601)) then
    H := 'Chennai';
    perform _seed_host(601,H,13.04,80.26,'Keerthana','Woman',31,'Doctor','Kutcheri season is my favourite season.',FC,WE,'👩🏾‍⚕️',15,'[["Music Academy concert","concerts",13,"Hosted",4.9,4]]');
    perform _seed_host(602,H,13.06,80.26,'Prakash','Man',29,'Engineer','Sathyam regular, beach at sunrise.',FM,WD,'👨🏾‍💻',11,'[["Marina sunrise walk","cafe",7,"Hosted",4.8,4]]');
    perform _seed_host(603,H,13.03,80.27,'Janani','Woman',27,'Dance teacher','Mylapore mornings, filter coffee always.',F,WD,'👩🏽‍🏫',12,'[["Mylapore tiffin","cafe",10,"Hosted",4.9,3]]');
    perform _seed_host(604,H,13.00,80.27,'Arvind','Man',33,'Chef','Seafood on ECR, any day.',F,WE,'👨🏽‍🍳',9,'[["Seafood lunch on ECR","cafe",16,"Hosted",4.7,4]]');
    perform _seed_host(605,H,13.06,80.24,'Nila','Non-binary',26,'Writer','Bookshops and open mics.',FC,WE,'🧑🏾',7,'[["Open-mic night","concerts",8,"Hosted",4.8,6]]');
    perform _seed_host(606,H,13.08,80.21,'Meenakshi','Woman',30,'Architect','Heritage walks and board games.',FM,WD,'👩🏻‍💼',10,'[["Mylapore heritage walk","cafe",12,"Hosted",4.9,5]]');
    perform _seed_act(602,'cafe','Sunrise walk on Marina Beach, sundal after',4,_t_next(6),null,'Marina Beach, near the lighthouse','own',H,null,D,p_lat=>13.0500,p_lng=>80.2824);
    perform _seed_act(603,'cafe','Filter coffee and tiffin in Mylapore',4,_t_next(8),null,'Saravana Bhavan, Mylapore','own',H,'{601}',D,p_lat=>13.0339,p_lng=>80.2677);
    perform _seed_act(604,'cafe','Evening at Elliot''s Beach, snacks from the carts',4,_t_next(18),null,'Elliot''s Beach, Besant Nagar','split',H,null,D,400,p_lat=>13.0003,p_lng=>80.2717);
    perform _seed_act(602,'movies','Evening show at Sathyam',4,_t_next(20,30),null,'Sathyam Cinemas, Royapettah','split',H,'{605}',D,1200,p_lat=>13.0555,p_lng=>80.2580);
    perform _seed_act(605,'concerts','Open-mic night in Nungambakkam',6,_t_next(20),null,'Open-mic café, Nungambakkam','own',H,null,D,p_lat=>13.0600,p_lng=>80.2420);
    perform _seed_act(606,'cafe','Board games in Anna Nagar, beginners welcome',5,_t_next(19),null,'Board game café, Anna Nagar','own',H,'{602,605}',D,p_lat=>13.0850,p_lng=>80.2101);
    perform _seed_act(601,'cafe','Shopping and snacks on Pondy Bazaar',4,_t_next(17),wo,'Pondy Bazaar, T Nagar','own',H,null,D,p_lat=>13.0410,p_lng=>80.2340);
    perform _seed_act(604,'concerts','Indie gig at a Besant Nagar café',4,_t_next(21),null,'Café in Besant Nagar','own',H,null,D,p_lat=>13.0010,p_lng=>80.2660);
    perform _seed_act(602,'movies','Late show at Phoenix Marketcity',3,_t_next(22),null,'PVR, Phoenix Marketcity, Velachery','split',H,null,D,1000,p_lat=>12.9918,p_lng=>80.2170);
    perform _seed_act(601,'concerts','Carnatic concert at the Music Academy',4,_t_at(4,18),null,'Music Academy, TTK Road','own',H,'{603}',W,p_lat=>13.0440,p_lng=>80.2590);
    perform _seed_act(604,'cafe','Seafood lunch on ECR',4,_t_at(5,13),null,'Seafood restaurant, ECR, Injambakkam','split',H,null,W,2400,p_lat=>12.9150,p_lng=>80.2500);
    perform _seed_act(606,'cafe','Craft village visit at DakshinaChitra',5,_t_at(6,10),null,'DakshinaChitra, Muttukadu','split',H,null,W,800,p_lat=>12.8230,p_lng=>80.2420);
    perform _seed_act(605,'cafe','Book browsing at Higginbothams, coffee after',4,_t_at(3,16),null,'Higginbothams, Anna Salai','own',H,null,W,p_lat=>13.0640,p_lng=>80.2740);
    perform _seed_act(603,'cafe','Morning walk in the Theosophical Society gardens',4,_t_at(7,7),null,'Theosophical Society, Adyar','own',H,null,W,p_lat=>13.0120,p_lng=>80.2580);
    perform _seed_act(605,'movies','French film night at Alliance Française',4,_t_at(8,18,30),null,'Alliance Française, Nungambakkam','own',H,'{606}',W,p_lat=>13.0670,p_lng=>80.2460);
    perform _seed_act(606,'cafe','Mylapore heritage walk around the temple tank',5,_t_at(9,7),null,'Kapaleeshwarar temple tank, Mylapore','own',H,null,W,p_lat=>13.0335,p_lng=>80.2698);
  end if;

  if not exists (select 1 from profiles where id = _sid(701)) then
    H := 'Ahmedabad';
    perform _seed_host(701,H,23.03,72.56,'Hetal','Woman',30,'Chartered accountant','Manek Chowk after midnight.',F,LN,'👩🏽‍💼',12,'[["Manek Chowk late-night food","cafe",8,"Hosted",4.8,4]]');
    perform _seed_host(702,H,23.03,72.59,'Parth','Man',32,'Textile designer','Heritage walks through the pols.',F,WD,'👨🏽‍🎨',17,'[["Pol heritage walk","cafe",14,"Hosted",4.9,5]]');
    perform _seed_host(703,H,23.04,72.55,'Riya','Woman',23,'Architecture student','Film club and chai.',M,WE,'👩🏻‍🎓',5,'[["Film club screening","movies",10,"Hosted",4.7,5]]');
    perform _seed_host(704,H,23.04,72.51,'Jignesh','Man',29,'Engineer','Board games and thali lunches.',F,WD,'👨🏻‍💻',9,'[["Board game night","cafe",11,"Hosted",4.8,5]]');
    perform _seed_host(705,H,23.03,72.53,'Krupa','Woman',27,'Singer','Sufi and folk nights.',C,WE,'👩🏾‍🎤',15,'[["Sufi night","concerts",6,"Hosted",4.9,4]]');
    perform _seed_host(706,H,23.02,72.57,'Neil','Non-binary',28,'Photographer','Riverfront sunsets.',F,WE,'🧑🏽',8,'[["Riverfront sunset walk","cafe",9,"Hosted",4.8,4]]');
    perform _seed_act(706,'cafe','Sunset walk on the Sabarmati Riverfront',4,_t_next(18),null,'Sabarmati Riverfront, near Ellis Bridge','own',H,null,D,p_lat=>23.0250,p_lng=>72.5710);
    perform _seed_act(701,'cafe','Late-night food at Manek Chowk',4,_t_next(22),null,'Manek Chowk','split',H,'{704}',D,600,p_lat=>23.0240,p_lng=>72.5880);
    perform _seed_act(704,'cafe','Gujarati thali lunch at Agashiye',4,_t_next(13),null,'Agashiye, Lal Darwaja','split',H,null,D,2800,p_lat=>23.0250,p_lng=>72.5830);
    perform _seed_act(703,'movies','Evening show at Ahmedabad One',3,_t_next(20,30),null,'PVR, Ahmedabad One mall, Vastrapur','split',H,null,D,900,p_lat=>23.0395,p_lng=>72.5310);
    perform _seed_act(705,'concerts','Open-mic night in Navrangpura',6,_t_next(20),null,'Open-mic café, Navrangpura','own',H,'{703}',D,p_lat=>23.0370,p_lng=>72.5600);
    perform _seed_act(704,'cafe','Board games in Bodakdev, beginners welcome',5,_t_next(19),null,'Board game café, Bodakdev','own',H,'{702,706}',D,p_lat=>23.0395,p_lng=>72.5140);
    perform _seed_act(701,'cafe','Snacks and shopping at the Law Garden night market',4,_t_next(19,30),wo,'Law Garden night market','own',H,null,D,p_lat=>23.0270,p_lng=>72.5560);
    perform _seed_act(706,'cafe','Evening at Kankaria Lake',4,_t_next(18,30),null,'Kankaria Lake, main gate','own',H,null,D,p_lat=>23.0060,p_lng=>72.6020);
    perform _seed_act(705,'concerts','Live acoustic set on SG Highway',4,_t_next(21),null,'Café on SG Highway','own',H,null,D,p_lat=>23.0300,p_lng=>72.5070);
    perform _seed_act(702,'cafe','Old city heritage walk through the pols',5,_t_at(4,8),null,'Swaminarayan Temple, Kalupur','own',H,'{701}',W,p_lat=>23.0270,p_lng=>72.5920);
    perform _seed_act(706,'cafe','Morning at Sabarmati Ashram, chai after',4,_t_at(5,9),null,'Sabarmati Ashram','own',H,null,W,p_lat=>23.0607,p_lng=>72.5807);
    perform _seed_act(705,'concerts','Sufi and folk night',4,_t_at(6,20),null,'Music café, Satellite','own',H,'{702}',W,p_lat=>23.0280,p_lng=>72.5250);
    perform _seed_act(703,'movies','Film club screening, chai after',5,_t_at(3,18,30),null,'Café near CEPT University, Navrangpura','own',H,null,W,p_lat=>23.0390,p_lng=>72.5480);
    perform _seed_act(702,'cafe','Trip to Adalaj stepwell, breakfast on the way',4,_t_at(7,7,30),null,'Adalaj Stepwell','split',H,null,W,800,p_lat=>23.1668,p_lng=>72.5807);
    perform _seed_act(704,'movies','Weekend blockbuster at Himalaya Mall',4,_t_at(8,15),null,'INOX, Himalaya Mall, Drive-in Road','split',H,null,W,1000,p_lat=>23.0490,p_lng=>72.5310);
    perform _seed_act(701,'cafe','Morning walk around Vastrapur Lake',4,_t_at(9,7),null,'Vastrapur Lake','own',H,null,W,p_lat=>23.0370,p_lng=>72.5270);
  end if;
end $$;
