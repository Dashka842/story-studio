-- Cloud sync history, recovery points, scheduled backups, device registry and diagnostics.
create table if not exists public.workspace_revisions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  workspace jsonb not null,
  revision_kind text not null default 'change' check (revision_kind in ('change','manual','scheduled','restore')),
  label text,
  size_bytes bigint not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists workspace_revisions_user_created_idx
  on public.workspace_revisions(user_id, created_at desc);

create table if not exists public.workspace_backup_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default true,
  interval_hours integer not null default 24 check (interval_hours between 6 and 720),
  retention_count integer not null default 20 check (retention_count between 3 and 100),
  warning_threshold_mb integer not null default 0 check (warning_threshold_mb between 0 and 100000),
  updated_at timestamptz not null default now()
);

create table if not exists public.workspace_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_key text not null,
  device_name text not null default 'Неизвестное устройство',
  user_agent text,
  last_seen timestamptz not null default now(),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique(user_id, device_key)
);
create index if not exists workspace_devices_user_seen_idx
  on public.workspace_devices(user_id, last_seen desc);

alter table public.workspace_revisions enable row level security;
alter table public.workspace_backup_preferences enable row level security;
alter table public.workspace_devices enable row level security;

drop policy if exists "Users manage own workspace revisions" on public.workspace_revisions;
create policy "Users manage own workspace revisions" on public.workspace_revisions
  for select using (auth.uid() = user_id);
drop policy if exists "Users manage own backup preferences" on public.workspace_backup_preferences;
create policy "Users manage own backup preferences" on public.workspace_backup_preferences
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Users manage own devices" on public.workspace_devices;
create policy "Users manage own devices" on public.workspace_devices
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

revoke all on public.workspace_revisions from anon;
revoke all on public.workspace_backup_preferences from anon;
revoke all on public.workspace_devices from anon;
grant select on public.workspace_revisions to authenticated;
grant select, insert, update, delete on public.workspace_backup_preferences to authenticated;
grant select, insert, update, delete on public.workspace_devices to authenticated;

create or replace function public.ensure_workspace_backup_preferences()
returns trigger language plpgsql security definer set search_path = public
as $function$
begin
  insert into public.workspace_backup_preferences(user_id) values (new.user_id)
  on conflict (user_id) do nothing;
  return new;
end;
$function$;
drop trigger if exists user_workspaces_default_backup_preferences on public.user_workspaces;
create trigger user_workspaces_default_backup_preferences
  after insert on public.user_workspaces
  for each row execute function public.ensure_workspace_backup_preferences();

insert into public.workspace_backup_preferences(user_id)
select user_id from public.user_workspaces on conflict (user_id) do nothing;

create or replace function public.capture_workspace_revision()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and old.workspace is distinct from new.workspace then
    insert into public.workspace_revisions(user_id, workspace, revision_kind, size_bytes)
    values (new.user_id, old.workspace, 'change', octet_length(old.workspace::text));
  elsif tg_op = 'INSERT' then
    insert into public.workspace_revisions(user_id, workspace, revision_kind, size_bytes)
    values (new.user_id, new.workspace, 'change', octet_length(new.workspace::text));
  end if;
  delete from public.workspace_revisions
    where user_id = new.user_id and revision_kind = 'change'
      and id not in (select id from public.workspace_revisions
        where user_id = new.user_id and revision_kind = 'change'
        order by created_at desc limit 100);
  return new;
end;
$$;

drop trigger if exists user_workspaces_capture_revision on public.user_workspaces;
create trigger user_workspaces_capture_revision
  after insert or update of workspace on public.user_workspaces
  for each row execute function public.capture_workspace_revision();

create or replace function public.create_workspace_checkpoint(p_label text default null)
returns uuid language plpgsql security definer set search_path = public
as $$
declare v_user uuid := auth.uid(); v_id uuid;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  insert into public.workspace_revisions(user_id, workspace, revision_kind, label, size_bytes)
  select user_id, workspace, 'manual', left(coalesce(p_label, 'Ручная точка восстановления'), 120),
         octet_length(workspace::text)
  from public.user_workspaces where user_id = v_user
  returning id into v_id;
  if v_id is null then raise exception 'Workspace not found'; end if;
  return v_id;
end;
$$;

create or replace function public.restore_workspace_checkpoint(p_checkpoint_id uuid)
returns timestamptz language plpgsql security definer set search_path = public
as $$
declare v_user uuid := auth.uid(); v_workspace jsonb; v_updated timestamptz;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  select workspace into v_workspace from public.workspace_revisions
    where id = p_checkpoint_id and user_id = v_user;
  if v_workspace is null then raise exception 'Recovery point not found'; end if;
  update public.user_workspaces set workspace = v_workspace, updated_at = now()
    where user_id = v_user returning updated_at into v_updated;
  if v_updated is null then raise exception 'Workspace not found'; end if;
  insert into public.workspace_revisions(user_id, workspace, revision_kind, label, size_bytes)
    values (v_user, v_workspace, 'restore', 'Восстановление точки', octet_length(v_workspace::text));
  return v_updated;
end;
$$;

create or replace function public.run_scheduled_workspace_backups()
returns integer language plpgsql security definer set search_path = public
as $$
declare v_row record; v_count integer := 0;
begin
  for v_row in
    select w.user_id, w.workspace, p.interval_hours, p.retention_count
    from public.user_workspaces w
    join public.workspace_backup_preferences p on p.user_id = w.user_id
    where p.enabled and not exists (
      select 1 from public.workspace_revisions r
      where r.user_id = w.user_id and r.revision_kind = 'scheduled'
        and r.created_at > now() - make_interval(hours => p.interval_hours)
    )
  loop
    insert into public.workspace_revisions(user_id, workspace, revision_kind, label, size_bytes)
    values (v_row.user_id, v_row.workspace, 'scheduled', 'Автоматическая резервная копия',
            octet_length(v_row.workspace::text));
    delete from public.workspace_revisions
      where user_id = v_row.user_id and revision_kind = 'scheduled'
        and id not in (
          select id from public.workspace_revisions
          where user_id = v_row.user_id and revision_kind = 'scheduled'
          order by created_at desc limit v_row.retention_count
        );
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create or replace function public.get_workspace_storage_usage()
returns jsonb language plpgsql security definer set search_path = public
as $$
declare v_user uuid := auth.uid(); v_workspace bigint := 0; v_history bigint := 0; v_count integer := 0;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  select coalesce((select octet_length(workspace::text) from public.user_workspaces where user_id = v_user),0) into v_workspace;
  select coalesce(sum(size_bytes),0), count(*) into v_history, v_count
    from public.workspace_revisions where user_id = v_user;
  return jsonb_build_object('workspace_bytes',v_workspace,'history_bytes',v_history,
    'total_bytes',v_workspace+v_history,'revision_count',v_count);
end;
$$;

create or replace function public.get_workspace_health()
returns jsonb language plpgsql security definer set search_path = public
as $$
declare v_user uuid := auth.uid(); v_workspace_exists boolean; v_revision_count integer; v_payload_valid boolean := false; v_schema_version integer; v_rls_enabled boolean := false;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  select exists(select 1 from public.user_workspaces where user_id=v_user) into v_workspace_exists;
  select coalesce(jsonb_typeof(workspace)='object' and jsonb_typeof(workspace->'stories')='array' and jsonb_typeof(workspace->'characters')='array' and jsonb_typeof(workspace->'notes')='array',false),
         nullif(workspace->>'schemaVersion','')::integer into v_payload_valid,v_schema_version
    from public.user_workspaces where user_id=v_user;
  select relrowsecurity into v_rls_enabled from pg_class where oid='public.user_workspaces'::regclass;
  select count(*) into v_revision_count from public.workspace_revisions where user_id=v_user;
  return jsonb_build_object('workspace_available',v_workspace_exists,'workspace_payload_valid',v_payload_valid,'workspace_schema_version',v_schema_version,'workspace_rls_enabled',v_rls_enabled,
    'revision_history_available',to_regclass('public.workspace_revisions') is not null,
    'backup_scheduler_available',to_regclass('public.workspace_backup_preferences') is not null,
    'device_registry_available',to_regclass('public.workspace_devices') is not null,
    'revision_count',v_revision_count,'checked_at',now());
end;
$$;

revoke all on function public.create_workspace_checkpoint(text) from public, anon;
revoke all on function public.restore_workspace_checkpoint(uuid) from public, anon;
revoke all on function public.get_workspace_storage_usage() from public, anon;
revoke all on function public.get_workspace_health() from public, anon;
revoke all on function public.run_scheduled_workspace_backups() from public, anon, authenticated;
revoke all on function public.capture_workspace_revision() from public, anon, authenticated;
revoke all on function public.ensure_workspace_backup_preferences() from public, anon, authenticated;
grant execute on function public.create_workspace_checkpoint(text) to authenticated;
grant execute on function public.restore_workspace_checkpoint(uuid) to authenticated;
grant execute on function public.get_workspace_storage_usage() to authenticated;
grant execute on function public.get_workspace_health() to authenticated;

-- Supabase projects provide pg_cron; the hourly job checks each account's own interval.
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule(
  'story-studio-scheduled-backups',
  '17 * * * *',
  $$select public.run_scheduled_workspace_backups();$$
) where not exists (select 1 from cron.job where jobname = 'story-studio-scheduled-backups');
