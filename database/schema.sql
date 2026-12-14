-- Provision the secret digests separately, never in migrations or in the public tree.
create schema abrar;
revoke all on schema abrar from public,anon,authenticated;
create table abrar.settings (
  singleton boolean primary key default true check (singleton),
  server_hash text not null check(length(server_hash)=64),
  teacher_hash text not null,
  revision int not null default 1
);
create table abrar.students (
  email text primary key check(length(email)<=254 and email=lower(trim(email))),
  state text not null check (state in ('pending','approved','rejected','suspended')),
  device text, request_device text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version int not null default 1
);
create table abrar.limits (
  id text primary key,
  start_at timestamptz not null default now(),
  hits int not null default 1
);
alter table abrar.students enable row level security;
alter table abrar.settings enable row level security;
alter table abrar.limits enable row level security;
revoke all on all tables in schema abrar from public,anon,authenticated;
create function abrar.run(token text, op text, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  cfg abrar.settings; st abrar.students; n int;
  mail text:=args->>'email'; dev text:=args->>'device';
  result text; act text:=args->>'action';
begin
  select * into cfg from abrar.settings where singleton;
  if not found or token is null or cfg.server_hash <> encode(sha256(convert_to(token,'UTF8')),'hex')
    then raise exception 'Forbidden' using errcode='42501'; end if;
  if op='throttle' then
    delete from abrar.limits where start_at<now()-interval '10 minutes';
    insert into abrar.limits(id) values (args->>'id')
      on conflict(id) do update set hits=abrar.limits.hits+1 returning hits into n;
    return jsonb_build_object('ok',n<=case when args->>'kind'='teacher' then 15 else 100 end);
  end if;
  if op='credential' then
    return jsonb_build_object('hash',cfg.teacher_hash,'revision',cfg.revision);
  end if;
  if op in ('teacher','list','add','change','password') then
    if (args->>'revision')::int is distinct from cfg.revision then
      return jsonb_build_object('error','expired'); end if;
    if op='teacher' then return '{"ok":true}'::jsonb; end if;
    if op='password' then
      update abrar.settings set teacher_hash=args->>'hash',revision=revision+1
      where singleton and revision=cfg.revision returning revision into n;
      if not found then return '{"error":"expired"}'::jsonb; end if;
      return jsonb_build_object('revision',n);
    end if;
    if op='list' then
      return jsonb_build_object('students',coalesce((
        select jsonb_agg(jsonb_build_object(
          'email',s.email,'state',s.state,'version',s.version,'created',s.created_at,
          'updated',s.updated_at,'code',upper(left(s.request_device,6)),
          'connected',s.device is not null) order by (s.request_device is not null) desc,s.updated_at desc)
        from abrar.students s),'[]'::jsonb));
    end if;
    if op='add' then
      insert into abrar.students(email,state) values(mail,'approved') on conflict do nothing;
      if not found then return '{"error":"exists"}'::jsonb; end if;
      return '{"ok":true}'::jsonb;
    end if;
    select * into st from abrar.students where email=mail for update;
    if not found or st.version is distinct from (args->>'version')::int then
      return '{"error":"stale"}'::jsonb;
    end if;
    if act='approve' and st.state='pending' or act='transfer' and st.state='approved' and st.request_device is not null then
      st.state:='approved'; st.device:=st.request_device; st.request_device:=null;
    elsif act='reject' and st.state='pending' then
      st.state:='rejected'; st.request_device:=null;
    elsif act='decline' and st.state='approved' and st.request_device is not null then
      st.request_device:=null;
    elsif act='suspend' and st.state='approved' then
      st.state:='suspended'; st.request_device:=null;
    elsif act='restore' and st.state in ('suspended','rejected') then
      st.state:='approved';
    elsif act='reset' and st.state='approved' and st.device is not null then
      st.device:=null; st.request_device:=null;
    else return '{"error":"stale"}'::jsonb;
    end if;
    update abrar.students s set state=st.state,device=st.device,request_device=st.request_device,
      updated_at=now(),version=s.version+1 where s.email=mail;
    return '{"ok":true}'::jsonb;
  end if;
  if op in ('enter','status') and dev ~ '^[a-f0-9]{64}$' then
    if op='enter' then
      insert into abrar.students(email,state,request_device) values(mail,'pending',dev)
        on conflict do nothing;
    end if;
    select * into st from abrar.students where email=mail for update;
    if not found then return '{"error":"expired"}'::jsonb; end if;
    if op='enter' and st.state='approved' then
      if st.device is null then
        update abrar.students set device=dev,version=version+1,updated_at=now()
        where email=mail returning * into st;
      elsif st.device<>dev and st.request_device is null then
        update abrar.students set request_device=dev,version=version+1,updated_at=now()
        where email=mail returning * into st;
      end if;
    end if;
    result:=case
      when st.state='approved' and st.device=dev then 'approved'
      when st.state='approved' and st.request_device=dev then 'pending-device'
      when st.state='pending' and st.request_device=dev then 'pending'
      when st.state in ('rejected','suspended') then st.state
      when st.request_device is not null then 'busy'
      else 'inactive' end;
    return jsonb_build_object('state',result,'code',case when result in ('pending','pending-device') then upper(left(dev,6)) end);
  end if;
  raise exception 'Unknown operation' using errcode='22023';
end $$;
revoke all on function abrar.run(text,text,jsonb) from public,anon,authenticated;
grant usage on schema abrar to anon;
grant execute on function abrar.run(text,text,jsonb) to anon;
create function public.abrar_v1(token text,op text,args jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select abrar.run(token,op,args)
$$;
revoke all on function public.abrar_v1(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.abrar_v1(text,text,jsonb) to anon;
notify pgrst,'reload schema';
