-- سامانه کیمیا سرام — ساختار دیتابیس Supabase
-- اجرا: Supabase Dashboard → SQL Editor → New query → این فایل را Paste و Run کنید (فقط یک بار).

-- ───────── پروفایل کاربران ─────────
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  name text not null,
  role text not null default 'sales',
  title text not null default '',
  unit text not null default '',
  personnel text not null,
  active boolean not null default false,
  created_at timestamptz not null default now()
);
create sequence if not exists public.personnel_seq start 2001;

-- ───────── داده‌های مشترک ─────────
create table if not exists public.cases (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create table if not exists public.notices (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_by uuid
);
create table if not exists public.app_settings (
  key text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

-- ───────── توابع کمکی ─────────
create or replace function public.is_active() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.profiles where id = auth.uid() and active) $$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.profiles where id = auth.uid() and active and role = 'admin') $$;

-- با ثبت‌نام: پروفایل ساخته می‌شود. اولین کاربر = مدیر سیستم (فعال). بقیه تا تأیید مدیر غیرفعال‌اند.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  req text := coalesce(new.raw_user_meta_data->>'role', 'sales');
  first_user boolean;
  r text; t text; u text;
begin
  select not exists (select 1 from public.profiles) into first_user;
  if first_user then
    r := 'admin'; t := 'مدیر سیستم'; u := 'فناوری';
  else
    case req
      when 'salesManager' then r := req; t := 'مدیر فروش';          u := 'فروش';
      when 'accountant'   then r := req; t := 'حسابدار';             u := 'حسابداری';
      when 'finance'      then r := req; t := 'مدیر مالی';           u := 'مالی';
      when 'ceo'          then r := req; t := 'مدیرعامل';            u := 'مدیریت';
      when 'weighbridge'  then r := req; t := 'مسئول باسکول و خروج'; u := 'لجستیک';
      when 'archive'      then r := req; t := 'مسئول بایگانی فروش';  u := 'فروش';
      else                     r := 'sales'; t := 'کارشناس فروش';    u := 'فروش';
    end case;
  end if;
  insert into public.profiles (id, username, name, role, title, unit, personnel, active)
  values (new.id,
          lower(coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1))),
          coalesce(nullif(new.raw_user_meta_data->>'name', ''), 'کاربر'),
          r, t, u, nextval('public.personnel_seq')::text, first_user);
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- ───────── دسترسی (RLS) ─────────
alter table public.profiles     enable row level security;
alter table public.cases        enable row level security;
alter table public.notices      enable row level security;
alter table public.app_settings enable row level security;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_active());
drop policy if exists profiles_admin_update on public.profiles;
create policy profiles_admin_update on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists cases_all on public.cases;
create policy cases_all on public.cases for all to authenticated
  using (public.is_active()) with check (public.is_active());
drop policy if exists notices_all on public.notices;
create policy notices_all on public.notices for all to authenticated
  using (public.is_active()) with check (public.is_active());
drop policy if exists settings_all on public.app_settings;
create policy settings_all on public.app_settings for all to authenticated
  using (public.is_active()) with check (public.is_active());

-- ───────── فایل‌های حواله (خصوصی) ─────────
insert into storage.buckets (id, name, public) values ('case-files', 'case-files', false)
on conflict (id) do nothing;

drop policy if exists case_files_select on storage.objects;
create policy case_files_select on storage.objects for select to authenticated
  using (bucket_id = 'case-files' and public.is_active());
drop policy if exists case_files_insert on storage.objects;
create policy case_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'case-files' and public.is_active());

-- ───────── لحظه‌ای (Realtime) ─────────
do $$ begin
  alter publication supabase_realtime add table public.cases;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.notices;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.app_settings;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.profiles;
exception when duplicate_object then null; end $$;

-- ═══════════════════════════════════════════════════════════════
-- کنترل دسترسی و منطق تأیید سمت سرور (نسخه امن)
-- این توابع باید بعد از schema اولیه اجرا شوند.
-- ═══════════════════════════════════════════════════════════════

-- نقش موردنیاز برای هر مرحله
create or replace function public.role_for_step(step text)
returns text language sql immutable as $$
  select case step
    when 'sales'      then 'sales'
    when 'salesMgr'   then 'salesManager'
    when 'accountant' then 'accountant'
    when 'finance'    then 'finance'
    when 'ceo'        then 'ceo'
    else null
  end
$$;

-- پروفایل کاربر فعلی
create or replace function public.current_profile()
returns public.profiles
language sql stable security definer set search_path = public as $$
  select * from public.profiles where id = auth.uid() and active limit 1
$$;

-- آیا کاربر فعلی می‌تواند روی این مرحله عمل کند؟
create or replace function public.can_act_on_step(p_role text, p_step text)
returns boolean language sql immutable as $$
  select p_role = 'admin' or p_role = public.role_for_step(p_step)
$$;

-- مسیر تأیید بر اساس needAccountant / needFinance
create or replace function public.approval_path(need_acc boolean, need_fin boolean)
returns text[] language sql immutable as $$
  select array_remove(array[
    'sales',
    'salesMgr',
    case when need_acc then 'accountant' else null end,
    case when need_fin then 'finance' else null end,
    'ceo'
  ], null)
$$;

-- ───────── RPC: تأیید پرونده ─────────
create or replace function public.case_approve(
  p_case_id text,
  p_method text,          -- 'stamp' | 'sign'
  p_data_url text default null
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles;
  row public.cases;
  c jsonb;
  slot text;
  path text[];
  idx int;
  next_step text;
  mark jsonb;
  new_marks jsonb;
  hist jsonb;
  now_str text;
begin
  me := public.current_profile();
  if me is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;

  select * into row from public.cases where id = p_case_id for update;
  if not found then
    raise exception 'CASE_NOT_FOUND' using errcode = 'P0001';
  end if;

  c := row.data;

  -- وضعیت‌های غیرقابل‌تأیید
  if (c->>'rejected')::boolean or (c->>'stopped')::boolean
     or (c->>'step') in ('done', 'scale') then
    raise exception 'CASE_NOT_ACTIONABLE' using errcode = 'P0001';
  end if;

  slot := c->>'step';
  if not public.can_act_on_step(me.role, slot) then
    raise exception 'FORBIDDEN_ROLE' using errcode = 'P0001';
  end if;

  if p_method not in ('stamp', 'sign') then
    raise exception 'INVALID_METHOD' using errcode = 'P0001';
  end if;

  path := public.approval_path(
    coalesce((c->>'needAccountant')::boolean, false),
    coalesce((c->>'needFinance')::boolean, false)
  );
  idx := array_position(path, slot);
  if idx is null then
    raise exception 'INVALID_STEP' using errcode = 'P0001';
  end if;

  next_step := case when idx < array_length(path, 1) then path[idx + 1] else 'scale' end;

  now_str := to_char(now() at time zone 'Asia/Tehran', 'YYYY/MM/DD HH24:MI');
  -- تبدیل تقریبی به شمسی در سمت کلاینت انجام می‌شود؛ اینجا UTC/Tehran برای تاریخچه کافی است.
  -- برای دقت بیشتر می‌توان از extension استفاده کرد، فعلاً ISO نگه می‌داریم و کلاینت نمایش می‌دهد.

  mark := jsonb_build_object(
    'id', 'm' || extract(epoch from now())::bigint,
    'slot', slot,
    'user', me.name,
    'title', me.title,
    'at', now_str,
    'method', p_method,
    'dataUrl', p_data_url,
    'stale', false
  );

  -- حذف mark قبلی همان slot (غیر stale) و اضافه کردن mark جدید
  new_marks := coalesce(
    (select jsonb_agg(m) from jsonb_array_elements(coalesce(c->'marks', '[]'::jsonb)) m
     where not (m->>'slot' = slot and (m->>'stale')::boolean = false)),
    '[]'::jsonb
  ) || mark;

  hist := jsonb_build_object(
    'at', now_str,
    'actor', me.name,
    'action', case when p_method = 'sign' then 'امضای دستی' else 'تأیید و مهر' end,
    'note', case slot
      when 'sales' then 'کارشناس فروش'
      when 'salesMgr' then 'مدیر فروش'
      when 'accountant' then 'حسابدار'
      when 'finance' then 'مدیر مالی'
      when 'ceo' then 'مدیرعامل'
      else slot
    end
  );

  c := c
    || jsonb_build_object(
         'step', next_step,
         'returned', false,
         'marks', new_marks,
         'history', coalesce(c->'history', '[]'::jsonb) || hist
       );

  update public.cases
  set data = c, updated_at = now(), updated_by = me.id
  where id = p_case_id;

  return c;
end $$;

-- ───────── RPC: رد پرونده ─────────
create or replace function public.case_reject(
  p_case_id text,
  p_reason text
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles;
  row public.cases;
  c jsonb;
  hist jsonb;
  now_str text;
begin
  me := public.current_profile();
  if me is null then raise exception 'UNAUTHORIZED' using errcode = 'P0001'; end if;
  if length(trim(p_reason)) < 2 then raise exception 'REASON_REQUIRED' using errcode = 'P0001'; end if;

  select * into row from public.cases where id = p_case_id for update;
  if not found then raise exception 'CASE_NOT_FOUND' using errcode = 'P0001'; end if;
  c := row.data;

  if (c->>'rejected')::boolean or (c->>'stopped')::boolean
     or (c->>'step') in ('done', 'scale') then
    raise exception 'CASE_NOT_ACTIONABLE' using errcode = 'P0001';
  end if;

  if not public.can_act_on_step(me.role, c->>'step') and me.role <> 'admin' then
    raise exception 'FORBIDDEN_ROLE' using errcode = 'P0001';
  end if;

  now_str := to_char(now() at time zone 'Asia/Tehran', 'YYYY/MM/DD HH24:MI');
  hist := jsonb_build_object('at', now_str, 'actor', me.name, 'action', 'رد', 'note', trim(p_reason));

  c := c || jsonb_build_object(
    'rejected', true,
    'rejectReason', trim(p_reason),
    'history', coalesce(c->'history', '[]'::jsonb) || hist
  );

  update public.cases set data = c, updated_at = now(), updated_by = me.id where id = p_case_id;
  return c;
end $$;

-- ───────── RPC: برگشت برای اصلاح ─────────
create or replace function public.case_return(
  p_case_id text,
  p_to_slot text,
  p_reason text
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles;
  row public.cases;
  c jsonb;
  path text[];
  cut int;
  new_marks jsonb;
  hist jsonb;
  now_str text;
begin
  me := public.current_profile();
  if me is null then raise exception 'UNAUTHORIZED' using errcode = 'P0001'; end if;

  -- فقط نقش‌های مجاز می‌توانند برگشت دهند
  if me.role not in ('admin', 'ceo', 'salesManager', 'finance') then
    raise exception 'FORBIDDEN_ROLE' using errcode = 'P0001';
  end if;

  if length(trim(p_reason)) < 2 then raise exception 'REASON_REQUIRED' using errcode = 'P0001'; end if;
  if p_to_slot not in ('sales', 'salesMgr', 'accountant', 'finance', 'ceo') then
    raise exception 'INVALID_SLOT' using errcode = 'P0001';
  end if;

  select * into row from public.cases where id = p_case_id for update;
  if not found then raise exception 'CASE_NOT_FOUND' using errcode = 'P0001'; end if;
  c := row.data;

  if (c->>'rejected')::boolean or (c->>'stopped')::boolean
     or (c->>'step') in ('done') then
    raise exception 'CASE_NOT_ACTIONABLE' using errcode = 'P0001';
  end if;

  path := public.approval_path(
    coalesce((c->>'needAccountant')::boolean, false),
    coalesce((c->>'needFinance')::boolean, false)
  );
  cut := array_position(path, p_to_slot);
  if cut is null then raise exception 'INVALID_SLOT' using errcode = 'P0001'; end if;

  -- markهای بعد از نقطه برگشت را stale کن
  new_marks := coalesce(
    (select jsonb_agg(
      case when array_position(path, m->>'slot') > cut
           then m || '{"stale": true}'::jsonb
           else m end
     ) from jsonb_array_elements(coalesce(c->'marks', '[]'::jsonb)) m),
    '[]'::jsonb
  );

  now_str := to_char(now() at time zone 'Asia/Tehran', 'YYYY/MM/DD HH24:MI');
  hist := jsonb_build_object(
    'at', now_str, 'actor', me.name, 'action', 'برگشت برای اصلاح',
    'note', p_to_slot || ' — ' || trim(p_reason)
  );

  c := c || jsonb_build_object(
    'step', p_to_slot,
    'returned', true,
    'rejected', false,
    'stopped', false,
    'marks', new_marks,
    'history', coalesce(c->'history', '[]'::jsonb) || hist
  );

  update public.cases set data = c, updated_at = now(), updated_by = me.id where id = p_case_id;
  return c;
end $$;

-- ───────── RPC: توقف پرونده ─────────
create or replace function public.case_stop(
  p_case_id text,
  p_reason text
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles;
  row public.cases;
  c jsonb;
  hist jsonb;
  now_str text;
begin
  me := public.current_profile();
  if me is null then raise exception 'UNAUTHORIZED' using errcode = 'P0001'; end if;
  if length(trim(p_reason)) < 2 then raise exception 'REASON_REQUIRED' using errcode = 'P0001'; end if;

  -- توقف توسط نقش‌های مدیریتی
  if me.role not in ('admin', 'ceo', 'salesManager', 'finance') then
    raise exception 'FORBIDDEN_ROLE' using errcode = 'P0001';
  end if;

  select * into row from public.cases where id = p_case_id for update;
  if not found then raise exception 'CASE_NOT_FOUND' using errcode = 'P0001'; end if;
  c := row.data;

  if (c->>'rejected')::boolean or (c->>'stopped')::boolean or (c->>'step') = 'done' then
    raise exception 'CASE_NOT_ACTIONABLE' using errcode = 'P0001';
  end if;

  now_str := to_char(now() at time zone 'Asia/Tehran', 'YYYY/MM/DD HH24:MI');
  hist := jsonb_build_object('at', now_str, 'actor', me.name, 'action', 'توقف', 'note', trim(p_reason));

  c := c || jsonb_build_object(
    'stopped', true,
    'history', coalesce(c->'history', '[]'::jsonb) || hist
  );

  update public.cases set data = c, updated_at = now(), updated_by = me.id where id = p_case_id;
  return c;
end $$;

-- اجازه اجرای RPCها برای کاربران احراز هویت‌شده
grant execute on function public.case_approve(text, text, text) to authenticated;
grant execute on function public.case_reject(text, text) to authenticated;
grant execute on function public.case_return(text, text, text) to authenticated;
grant execute on function public.case_stop(text, text) to authenticated;

-- نکته امنیتی مهم:
-- فعلاً RLS همچنان اجازه upsert مستقیم را می‌دهد تا سازگاری با کلاینت فعلی حفظ شود.
-- در مرحله بعد می‌توان policy نوشتن روی cases را محدود کرد تا فقط از طریق این RPCها انجام شود.

-- ═══════════════════════════════════════════════════════════════
-- قفل فیلدهای گردش کار (step / marks / rejected / stopped / ...)
-- فقط توابع RPC با set_config مجاز به تغییر این فیلدها هستند.
-- بقیه فیلدها (پیام، پیوست، exit، versions و ...) همچنان از کلاینت قابل آپدیت‌اند.
-- ═══════════════════════════════════════════════════════════════

create or replace function public.cases_protect_workflow()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  old_c jsonb := coalesce(old.data, '{}'::jsonb);
  new_c jsonb := coalesce(new.data, '{}'::jsonb);
  allowed text;
begin
  -- اگر پرچم صریح از RPC ست شده باشد، اجازه بده
  allowed := current_setting('kimia.allow_workflow', true);
  if allowed = '1' then
    return new;
  end if;

  -- مدیر سیستم (از جدول profiles) می‌تواند در موارد اضطراری تغییر دهد
  if public.is_admin() then
    return new;
  end if;

  -- مقایسه فیلدهای حساس
  if (old_c->>'step') is distinct from (new_c->>'step')
     or (old_c->>'rejected') is distinct from (new_c->>'rejected')
     or (old_c->>'stopped') is distinct from (new_c->>'stopped')
     or (old_c->>'returned') is distinct from (new_c->>'returned')
     or (old_c->>'rejectReason') is distinct from (new_c->>'rejectReason')
     or (old_c->'marks') is distinct from (new_c->'marks')
  then
    raise exception 'WORKFLOW_LOCKED: تغییر مرحله/تأیید/رد فقط از طریق توابع امن سرور مجاز است'
      using errcode = 'P0001';
  end if;

  return new;
end $$;

drop trigger if exists trg_cases_protect_workflow on public.cases;
create trigger trg_cases_protect_workflow
  before update on public.cases
  for each row execute function public.cases_protect_workflow();

-- به‌روزرسانی RPCها: قبل از UPDATE پرچم را ست کنند
create or replace function public.case_approve(
  p_case_id text,
  p_method text,
  p_data_url text default null
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles;
  row public.cases;
  c jsonb;
  slot text;
  path text[];
  idx int;
  next_step text;
  mark jsonb;
  new_marks jsonb;
  hist jsonb;
  now_str text;
begin
  me := public.current_profile();
  if me is null then raise exception 'UNAUTHORIZED' using errcode = 'P0001'; end if;

  select * into row from public.cases where id = p_case_id for update;
  if not found then raise exception 'CASE_NOT_FOUND' using errcode = 'P0001'; end if;
  c := row.data;

  if (c->>'rejected')::boolean or (c->>'stopped')::boolean
     or (c->>'step') in ('done', 'scale') then
    raise exception 'CASE_NOT_ACTIONABLE' using errcode = 'P0001';
  end if;

  slot := c->>'step';
  if not public.can_act_on_step(me.role, slot) then
    raise exception 'FORBIDDEN_ROLE' using errcode = 'P0001';
  end if;
  if p_method not in ('stamp', 'sign') then
    raise exception 'INVALID_METHOD' using errcode = 'P0001';
  end if;

  path := public.approval_path(
    coalesce((c->>'needAccountant')::boolean, false),
    coalesce((c->>'needFinance')::boolean, false)
  );
  idx := array_position(path, slot);
  if idx is null then raise exception 'INVALID_STEP' using errcode = 'P0001'; end if;
  next_step := case when idx < array_length(path, 1) then path[idx + 1] else 'scale' end;

  now_str := to_char(now() at time zone 'Asia/Tehran', 'YYYY/MM/DD HH24:MI');
  mark := jsonb_build_object(
    'id', 'm' || extract(epoch from now())::bigint,
    'slot', slot, 'user', me.name, 'title', me.title,
    'at', now_str, 'method', p_method, 'dataUrl', p_data_url, 'stale', false
  );
  new_marks := coalesce(
    (select jsonb_agg(m) from jsonb_array_elements(coalesce(c->'marks', '[]'::jsonb)) m
     where not (m->>'slot' = slot and coalesce((m->>'stale')::boolean, false) = false)),
    '[]'::jsonb
  ) || mark;
  hist := jsonb_build_object(
    'at', now_str, 'actor', me.name,
    'action', case when p_method = 'sign' then 'امضای دستی' else 'تأیید و مهر' end,
    'note', case slot
      when 'sales' then 'کارشناس فروش' when 'salesMgr' then 'مدیر فروش'
      when 'accountant' then 'حسابدار' when 'finance' then 'مدیر مالی'
      when 'ceo' then 'مدیرعامل' else slot end
  );
  c := c || jsonb_build_object(
    'step', next_step, 'returned', false,
    'marks', new_marks,
    'history', coalesce(c->'history', '[]'::jsonb) || hist
  );

  perform set_config('kimia.allow_workflow', '1', true);
  update public.cases set data = c, updated_at = now(), updated_by = me.id where id = p_case_id;
  return c;
end $$;

create or replace function public.case_reject(p_case_id text, p_reason text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles; row public.cases; c jsonb; hist jsonb; now_str text;
begin
  me := public.current_profile();
  if me is null then raise exception 'UNAUTHORIZED' using errcode = 'P0001'; end if;
  if length(trim(p_reason)) < 2 then raise exception 'REASON_REQUIRED' using errcode = 'P0001'; end if;

  select * into row from public.cases where id = p_case_id for update;
  if not found then raise exception 'CASE_NOT_FOUND' using errcode = 'P0001'; end if;
  c := row.data;

  if (c->>'rejected')::boolean or (c->>'stopped')::boolean
     or (c->>'step') in ('done', 'scale') then
    raise exception 'CASE_NOT_ACTIONABLE' using errcode = 'P0001';
  end if;
  if not public.can_act_on_step(me.role, c->>'step') and me.role <> 'admin' then
    raise exception 'FORBIDDEN_ROLE' using errcode = 'P0001';
  end if;

  now_str := to_char(now() at time zone 'Asia/Tehran', 'YYYY/MM/DD HH24:MI');
  hist := jsonb_build_object('at', now_str, 'actor', me.name, 'action', 'رد', 'note', trim(p_reason));
  c := c || jsonb_build_object(
    'rejected', true, 'rejectReason', trim(p_reason),
    'history', coalesce(c->'history', '[]'::jsonb) || hist
  );

  perform set_config('kimia.allow_workflow', '1', true);
  update public.cases set data = c, updated_at = now(), updated_by = me.id where id = p_case_id;
  return c;
end $$;

create or replace function public.case_return(p_case_id text, p_to_slot text, p_reason text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles; row public.cases; c jsonb; path text[]; cut int;
  new_marks jsonb; hist jsonb; now_str text;
begin
  me := public.current_profile();
  if me is null then raise exception 'UNAUTHORIZED' using errcode = 'P0001'; end if;
  if me.role not in ('admin', 'ceo', 'salesManager', 'finance') then
    raise exception 'FORBIDDEN_ROLE' using errcode = 'P0001';
  end if;
  if length(trim(p_reason)) < 2 then raise exception 'REASON_REQUIRED' using errcode = 'P0001'; end if;
  if p_to_slot not in ('sales', 'salesMgr', 'accountant', 'finance', 'ceo') then
    raise exception 'INVALID_SLOT' using errcode = 'P0001';
  end if;

  select * into row from public.cases where id = p_case_id for update;
  if not found then raise exception 'CASE_NOT_FOUND' using errcode = 'P0001'; end if;
  c := row.data;

  if (c->>'rejected')::boolean or (c->>'stopped')::boolean or (c->>'step') = 'done' then
    raise exception 'CASE_NOT_ACTIONABLE' using errcode = 'P0001';
  end if;

  path := public.approval_path(
    coalesce((c->>'needAccountant')::boolean, false),
    coalesce((c->>'needFinance')::boolean, false)
  );
  cut := array_position(path, p_to_slot);
  if cut is null then raise exception 'INVALID_SLOT' using errcode = 'P0001'; end if;

  new_marks := coalesce(
    (select jsonb_agg(
      case when array_position(path, m->>'slot') > cut
           then m || '{"stale": true}'::jsonb else m end
     ) from jsonb_array_elements(coalesce(c->'marks', '[]'::jsonb)) m),
    '[]'::jsonb
  );
  now_str := to_char(now() at time zone 'Asia/Tehran', 'YYYY/MM/DD HH24:MI');
  hist := jsonb_build_object(
    'at', now_str, 'actor', me.name, 'action', 'برگشت برای اصلاح',
    'note', p_to_slot || ' — ' || trim(p_reason)
  );
  c := c || jsonb_build_object(
    'step', p_to_slot, 'returned', true, 'rejected', false, 'stopped', false,
    'marks', new_marks,
    'history', coalesce(c->'history', '[]'::jsonb) || hist
  );

  perform set_config('kimia.allow_workflow', '1', true);
  update public.cases set data = c, updated_at = now(), updated_by = me.id where id = p_case_id;
  return c;
end $$;

create or replace function public.case_stop(p_case_id text, p_reason text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles; row public.cases; c jsonb; hist jsonb; now_str text;
begin
  me := public.current_profile();
  if me is null then raise exception 'UNAUTHORIZED' using errcode = 'P0001'; end if;
  if length(trim(p_reason)) < 2 then raise exception 'REASON_REQUIRED' using errcode = 'P0001'; end if;
  if me.role not in ('admin', 'ceo', 'salesManager', 'finance') then
    raise exception 'FORBIDDEN_ROLE' using errcode = 'P0001';
  end if;

  select * into row from public.cases where id = p_case_id for update;
  if not found then raise exception 'CASE_NOT_FOUND' using errcode = 'P0001'; end if;
  c := row.data;

  if (c->>'rejected')::boolean or (c->>'stopped')::boolean or (c->>'step') = 'done' then
    raise exception 'CASE_NOT_ACTIONABLE' using errcode = 'P0001';
  end if;

  now_str := to_char(now() at time zone 'Asia/Tehran', 'YYYY/MM/DD HH24:MI');
  hist := jsonb_build_object('at', now_str, 'actor', me.name, 'action', 'توقف', 'note', trim(p_reason));
  c := c || jsonb_build_object(
    'stopped', true,
    'history', coalesce(c->'history', '[]'::jsonb) || hist
  );

  perform set_config('kimia.allow_workflow', '1', true);
  update public.cases set data = c, updated_at = now(), updated_by = me.id where id = p_case_id;
  return c;
end $$;

-- همچنین newVersion (بارگذاری نسخه جدید فایل) باید بتواند marks را stale و step را به sales برگرداند
-- پس یک RPC جدا برای آن هم اضافه می‌کنیم
create or replace function public.case_new_version(
  p_case_id text,
  p_name text,
  p_url text
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles; row public.cases; c jsonb; hist jsonb; now_str text;
  old_name text; old_url text; vers jsonb;
begin
  me := public.current_profile();
  if me is null then raise exception 'UNAUTHORIZED' using errcode = 'P0001'; end if;
  -- فقط فروش / مدیر فروش / ادمین
  if me.role not in ('admin', 'sales', 'salesManager') then
    raise exception 'FORBIDDEN_ROLE' using errcode = 'P0001';
  end if;
  if length(trim(p_name)) < 1 or length(trim(p_url)) < 1 then
    raise exception 'INVALID_METHOD' using errcode = 'P0001';
  end if;

  select * into row from public.cases where id = p_case_id for update;
  if not found then raise exception 'CASE_NOT_FOUND' using errcode = 'P0001'; end if;
  c := row.data;

  if (c->>'rejected')::boolean or (c->>'stopped')::boolean or (c->>'step') = 'done' then
    raise exception 'CASE_NOT_ACTIONABLE' using errcode = 'P0001';
  end if;

  old_name := coalesce(c->>'originalName', '');
  old_url := coalesce(c->>'originalUrl', '');
  now_str := to_char(now() at time zone 'Asia/Tehran', 'YYYY/MM/DD HH24:MI');

  vers := coalesce(c->'versions', '[]'::jsonb);
  if length(old_name) > 0 and length(old_url) > 0 then
    vers := vers || jsonb_build_object('name', old_name, 'url', old_url, 'at', now_str, 'by', me.name);
  end if;

  hist := jsonb_build_object(
    'at', now_str, 'actor', me.name, 'action', 'نسخه جدید فایل',
    'note', p_name || ' — نسخه قبلی حفظ شد؛ تأییدهای قبلی باطل شد'
  );

  -- همه marks را stale کن
  c := c || jsonb_build_object(
    'versions', vers,
    'originalName', p_name,
    'originalUrl', p_url,
    'step', 'sales',
    'returned', true,
    'rejected', false,
    'marks', coalesce(
      (select jsonb_agg(m || '{"stale": true}'::jsonb)
       from jsonb_array_elements(coalesce(c->'marks', '[]'::jsonb)) m),
      '[]'::jsonb
    ),
    'history', coalesce(c->'history', '[]'::jsonb) || hist
  );

  perform set_config('kimia.allow_workflow', '1', true);
  update public.cases set data = c, updated_at = now(), updated_by = me.id where id = p_case_id;
  return c;
end $$;

grant execute on function public.case_new_version(text, text, text) to authenticated;

-- ═══════════════════════════════════════════════════════════════
-- اعلان سمت سرور + بازگشت case و notice با هم
-- ═══════════════════════════════════════════════════════════════

create or replace function public.insert_notice(
  p_text text,
  p_case_id text,
  p_by uuid
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  nid text;
  n jsonb;
  now_str text;
begin
  nid := 'n' || extract(epoch from now())::bigint || substr(md5(random()::text), 1, 6);
  now_str := to_char(now() at time zone 'Asia/Tehran', 'YYYY/MM/DD HH24:MI');
  n := jsonb_build_object(
    'id', nid,
    'text', p_text,
    'at', now_str,
    'caseId', p_case_id,
    'read', false
  );
  insert into public.notices (id, data, created_at, updated_by)
  values (nid, n, now(), p_by);
  return n;
end $$;

-- ─── case_approve ───
create or replace function public.case_approve(
  p_case_id text,
  p_method text,
  p_data_url text default null
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles;
  row public.cases;
  c jsonb;
  slot text;
  path text[];
  idx int;
  next_step text;
  mark jsonb;
  new_marks jsonb;
  hist jsonb;
  now_str text;
  notice_text text;
  n jsonb;
begin
  me := public.current_profile();
  if me is null then raise exception 'UNAUTHORIZED' using errcode = 'P0001'; end if;

  select * into row from public.cases where id = p_case_id for update;
  if not found then raise exception 'CASE_NOT_FOUND' using errcode = 'P0001'; end if;
  c := row.data;

  if (c->>'rejected')::boolean or (c->>'stopped')::boolean
     or (c->>'step') in ('done', 'scale') then
    raise exception 'CASE_NOT_ACTIONABLE' using errcode = 'P0001';
  end if;

  slot := c->>'step';
  if not public.can_act_on_step(me.role, slot) then
    raise exception 'FORBIDDEN_ROLE' using errcode = 'P0001';
  end if;
  if p_method not in ('stamp', 'sign') then
    raise exception 'INVALID_METHOD' using errcode = 'P0001';
  end if;

  path := public.approval_path(
    coalesce((c->>'needAccountant')::boolean, false),
    coalesce((c->>'needFinance')::boolean, false)
  );
  idx := array_position(path, slot);
  if idx is null then raise exception 'INVALID_STEP' using errcode = 'P0001'; end if;
  next_step := case when idx < array_length(path, 1) then path[idx + 1] else 'scale' end;

  now_str := to_char(now() at time zone 'Asia/Tehran', 'YYYY/MM/DD HH24:MI');
  mark := jsonb_build_object(
    'id', 'm' || extract(epoch from now())::bigint,
    'slot', slot, 'user', me.name, 'title', me.title,
    'at', now_str, 'method', p_method, 'dataUrl', p_data_url, 'stale', false
  );
  new_marks := coalesce(
    (select jsonb_agg(m) from jsonb_array_elements(coalesce(c->'marks', '[]'::jsonb)) m
     where not (m->>'slot' = slot and coalesce((m->>'stale')::boolean, false) = false)),
    '[]'::jsonb
  ) || mark;
  hist := jsonb_build_object(
    'at', now_str, 'actor', me.name,
    'action', case when p_method = 'sign' then 'امضای دستی' else 'تأیید و مهر' end,
    'note', case slot
      when 'sales' then 'کارشناس فروش' when 'salesMgr' then 'مدیر فروش'
      when 'accountant' then 'حسابدار' when 'finance' then 'مدیر مالی'
      when 'ceo' then 'مدیرعامل' else slot end
  );
  c := c || jsonb_build_object(
    'step', next_step, 'returned', false,
    'marks', new_marks,
    'history', coalesce(c->'history', '[]'::jsonb) || hist
  );

  perform set_config('kimia.allow_workflow', '1', true);
  update public.cases set data = c, updated_at = now(), updated_by = me.id where id = p_case_id;

  notice_text := case when next_step = 'scale'
    then 'تأییدها کامل شد و پرونده به باسکول و بایگانی رفت.'
    else 'پرونده به مرحله بعد رفت.' end;
  n := public.insert_notice(notice_text, p_case_id, me.id);

  return jsonb_build_object('case', c, 'notice', n);
end $$;

-- ─── case_reject ───
create or replace function public.case_reject(p_case_id text, p_reason text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles; row public.cases; c jsonb; hist jsonb; now_str text; n jsonb;
begin
  me := public.current_profile();
  if me is null then raise exception 'UNAUTHORIZED' using errcode = 'P0001'; end if;
  if length(trim(p_reason)) < 2 then raise exception 'REASON_REQUIRED' using errcode = 'P0001'; end if;

  select * into row from public.cases where id = p_case_id for update;
  if not found then raise exception 'CASE_NOT_FOUND' using errcode = 'P0001'; end if;
  c := row.data;

  if (c->>'rejected')::boolean or (c->>'stopped')::boolean
     or (c->>'step') in ('done', 'scale') then
    raise exception 'CASE_NOT_ACTIONABLE' using errcode = 'P0001';
  end if;
  if not public.can_act_on_step(me.role, c->>'step') and me.role <> 'admin' then
    raise exception 'FORBIDDEN_ROLE' using errcode = 'P0001';
  end if;

  now_str := to_char(now() at time zone 'Asia/Tehran', 'YYYY/MM/DD HH24:MI');
  hist := jsonb_build_object('at', now_str, 'actor', me.name, 'action', 'رد', 'note', trim(p_reason));
  c := c || jsonb_build_object(
    'rejected', true, 'rejectReason', trim(p_reason),
    'history', coalesce(c->'history', '[]'::jsonb) || hist
  );

  perform set_config('kimia.allow_workflow', '1', true);
  update public.cases set data = c, updated_at = now(), updated_by = me.id where id = p_case_id;
  n := public.insert_notice('پرونده رد شد.', p_case_id, me.id);
  return jsonb_build_object('case', c, 'notice', n);
end $$;

-- ─── case_return ───
create or replace function public.case_return(p_case_id text, p_to_slot text, p_reason text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles; row public.cases; c jsonb; path text[]; cut int;
  new_marks jsonb; hist jsonb; now_str text; n jsonb;
begin
  me := public.current_profile();
  if me is null then raise exception 'UNAUTHORIZED' using errcode = 'P0001'; end if;
  if me.role not in ('admin', 'ceo', 'salesManager', 'finance') then
    raise exception 'FORBIDDEN_ROLE' using errcode = 'P0001';
  end if;
  if length(trim(p_reason)) < 2 then raise exception 'REASON_REQUIRED' using errcode = 'P0001'; end if;
  if p_to_slot not in ('sales', 'salesMgr', 'accountant', 'finance', 'ceo') then
    raise exception 'INVALID_SLOT' using errcode = 'P0001';
  end if;

  select * into row from public.cases where id = p_case_id for update;
  if not found then raise exception 'CASE_NOT_FOUND' using errcode = 'P0001'; end if;
  c := row.data;

  if (c->>'rejected')::boolean or (c->>'stopped')::boolean or (c->>'step') = 'done' then
    raise exception 'CASE_NOT_ACTIONABLE' using errcode = 'P0001';
  end if;

  path := public.approval_path(
    coalesce((c->>'needAccountant')::boolean, false),
    coalesce((c->>'needFinance')::boolean, false)
  );
  cut := array_position(path, p_to_slot);
  if cut is null then raise exception 'INVALID_SLOT' using errcode = 'P0001'; end if;

  new_marks := coalesce(
    (select jsonb_agg(
      case when array_position(path, m->>'slot') > cut
           then m || '{"stale": true}'::jsonb else m end
     ) from jsonb_array_elements(coalesce(c->'marks', '[]'::jsonb)) m),
    '[]'::jsonb
  );
  now_str := to_char(now() at time zone 'Asia/Tehran', 'YYYY/MM/DD HH24:MI');
  hist := jsonb_build_object(
    'at', now_str, 'actor', me.name, 'action', 'برگشت برای اصلاح',
    'note', p_to_slot || ' — ' || trim(p_reason)
  );
  c := c || jsonb_build_object(
    'step', p_to_slot, 'returned', true, 'rejected', false, 'stopped', false,
    'marks', new_marks,
    'history', coalesce(c->'history', '[]'::jsonb) || hist
  );

  perform set_config('kimia.allow_workflow', '1', true);
  update public.cases set data = c, updated_at = now(), updated_by = me.id where id = p_case_id;
  n := public.insert_notice('پرونده برای اصلاح برگشت داده شد.', p_case_id, me.id);
  return jsonb_build_object('case', c, 'notice', n);
end $$;

-- ─── case_stop ───
create or replace function public.case_stop(p_case_id text, p_reason text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles; row public.cases; c jsonb; hist jsonb; now_str text; n jsonb;
begin
  me := public.current_profile();
  if me is null then raise exception 'UNAUTHORIZED' using errcode = 'P0001'; end if;
  if length(trim(p_reason)) < 2 then raise exception 'REASON_REQUIRED' using errcode = 'P0001'; end if;
  if me.role not in ('admin', 'ceo', 'salesManager', 'finance') then
    raise exception 'FORBIDDEN_ROLE' using errcode = 'P0001';
  end if;

  select * into row from public.cases where id = p_case_id for update;
  if not found then raise exception 'CASE_NOT_FOUND' using errcode = 'P0001'; end if;
  c := row.data;

  if (c->>'rejected')::boolean or (c->>'stopped')::boolean or (c->>'step') = 'done' then
    raise exception 'CASE_NOT_ACTIONABLE' using errcode = 'P0001';
  end if;

  now_str := to_char(now() at time zone 'Asia/Tehran', 'YYYY/MM/DD HH24:MI');
  hist := jsonb_build_object('at', now_str, 'actor', me.name, 'action', 'توقف', 'note', trim(p_reason));
  c := c || jsonb_build_object(
    'stopped', true,
    'history', coalesce(c->'history', '[]'::jsonb) || hist
  );

  perform set_config('kimia.allow_workflow', '1', true);
  update public.cases set data = c, updated_at = now(), updated_by = me.id where id = p_case_id;
  n := public.insert_notice('پرونده متوقف شد.', p_case_id, me.id);
  return jsonb_build_object('case', c, 'notice', n);
end $$;

-- ─── case_new_version ───
create or replace function public.case_new_version(
  p_case_id text,
  p_name text,
  p_url text
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles; row public.cases; c jsonb; hist jsonb; now_str text;
  old_name text; old_url text; vers jsonb; n jsonb;
begin
  me := public.current_profile();
  if me is null then raise exception 'UNAUTHORIZED' using errcode = 'P0001'; end if;
  if me.role not in ('admin', 'sales', 'salesManager') then
    raise exception 'FORBIDDEN_ROLE' using errcode = 'P0001';
  end if;
  if length(trim(p_name)) < 1 or length(trim(p_url)) < 1 then
    raise exception 'INVALID_METHOD' using errcode = 'P0001';
  end if;

  select * into row from public.cases where id = p_case_id for update;
  if not found then raise exception 'CASE_NOT_FOUND' using errcode = 'P0001'; end if;
  c := row.data;

  if (c->>'rejected')::boolean or (c->>'stopped')::boolean or (c->>'step') = 'done' then
    raise exception 'CASE_NOT_ACTIONABLE' using errcode = 'P0001';
  end if;

  old_name := coalesce(c->>'originalName', '');
  old_url := coalesce(c->>'originalUrl', '');
  now_str := to_char(now() at time zone 'Asia/Tehran', 'YYYY/MM/DD HH24:MI');

  vers := coalesce(c->'versions', '[]'::jsonb);
  if length(old_name) > 0 and length(old_url) > 0 then
    vers := vers || jsonb_build_object('name', old_name, 'url', old_url, 'at', now_str, 'by', me.name);
  end if;

  hist := jsonb_build_object(
    'at', now_str, 'actor', me.name, 'action', 'نسخه جدید فایل',
    'note', p_name || ' — نسخه قبلی حفظ شد؛ تأییدهای قبلی باطل شد'
  );

  c := c || jsonb_build_object(
    'versions', vers,
    'originalName', p_name,
    'originalUrl', p_url,
    'step', 'sales',
    'returned', true,
    'rejected', false,
    'marks', coalesce(
      (select jsonb_agg(m || '{"stale": true}'::jsonb)
       from jsonb_array_elements(coalesce(c->'marks', '[]'::jsonb)) m),
      '[]'::jsonb
    ),
    'history', coalesce(c->'history', '[]'::jsonb) || hist
  );

  perform set_config('kimia.allow_workflow', '1', true);
  update public.cases set data = c, updated_at = now(), updated_by = me.id where id = p_case_id;
  n := public.insert_notice('نسخه جدید فایل بارگذاری شد.', p_case_id, me.id);
  return jsonb_build_object('case', c, 'notice', n);
end $$;

grant execute on function public.insert_notice(text, text, uuid) to authenticated;
grant execute on function public.case_approve(text, text, text) to authenticated;
grant execute on function public.case_reject(text, text) to authenticated;
grant execute on function public.case_return(text, text, text) to authenticated;
grant execute on function public.case_stop(text, text) to authenticated;
grant execute on function public.case_new_version(text, text, text) to authenticated;
