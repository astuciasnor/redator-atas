begin;

create schema redator_interno;
revoke all on schema redator_interno from public;
grant usage on schema redator_interno to authenticated;

create table public.redator_organizadores (
    email text not null check (email = lower(btrim(email)) and position('@' in email) > 1),
    instancia text not null check (instancia in ('conselho', 'nde')),
    primary key (email, instancia)
);

create table public.redator_reunioes (
    id uuid primary key default gen_random_uuid(),
    instancia text not null check (instancia in ('conselho', 'nde')),
    titulo text not null check (char_length(btrim(titulo)) between 1 and 160),
    data date not null,
    hora time,
    local_reuniao text not null default '' check (char_length(local_reuniao) <= 200),
    criada_por uuid not null default auth.uid() references auth.users(id),
    criada_em timestamptz not null default now()
);

create table public.redator_reuniao_acessos (
    reuniao_id uuid not null references public.redator_reunioes(id) on delete cascade,
    email text not null check (email = lower(btrim(email)) and position('@' in email) > 1),
    papel text not null check (papel in ('edicao', 'leitura')),
    primary key (reuniao_id, email)
);

create table public.redator_reuniao_itens (
    id uuid primary key default gen_random_uuid(),
    reuniao_id uuid not null references public.redator_reunioes(id) on delete cascade,
    tipo text not null check (tipo in ('pauta', 'informe')),
    titulo text not null check (char_length(btrim(titulo)) between 1 and 160),
    descricao text not null default '' check (char_length(descricao) <= 8000),
    versao integer not null default 1,
    criado_em timestamptz not null default now()
);

create index redator_acessos_email on public.redator_reuniao_acessos (email, reuniao_id);
create index redator_itens_reuniao on public.redator_reuniao_itens (reuniao_id, criado_em, id);
create index redator_reunioes_data on public.redator_reunioes (data desc, id);

-- O e-mail vem da conta confirmada no Auth, não do formulário do navegador.
create function redator_interno.email_confirmado() returns text
language sql stable security definer set search_path = '' as $$
    select lower(u.email)
    from auth.users u
    where u.id = (select auth.uid()) and u.email_confirmed_at is not null
$$;

-- Uma única regra de acesso à reunião, usada nas políticas das três tabelas.
create function redator_interno.papel(qual_reuniao uuid) returns text
language sql stable security definer set search_path = '' as $$
    select case when r.criada_por = (select auth.uid()) then 'dono' else a.papel end
    from public.redator_reunioes r
    left join public.redator_reuniao_acessos a
        on a.reuniao_id = r.id and a.email = (select redator_interno.email_confirmado())
    where r.id = qual_reuniao
$$;

revoke all on function redator_interno.email_confirmado() from public, anon, authenticated;
revoke all on function redator_interno.papel(uuid) from public, anon, authenticated;
grant execute on function redator_interno.email_confirmado() to authenticated;
grant execute on function redator_interno.papel(uuid) to authenticated;

create function redator_interno.avancar_versao() returns trigger
language plpgsql set search_path = '' as $$
begin
    new.versao := old.versao + 1;
    return new;
end
$$;

revoke all on function redator_interno.avancar_versao() from public, anon, authenticated;

create trigger redator_item_versao before update on public.redator_reuniao_itens
for each row execute function redator_interno.avancar_versao();

alter table public.redator_organizadores enable row level security;
alter table public.redator_reunioes enable row level security;
alter table public.redator_reuniao_acessos enable row level security;
alter table public.redator_reuniao_itens enable row level security;

revoke all on public.redator_organizadores, public.redator_reunioes, public.redator_reuniao_acessos,
    public.redator_reuniao_itens from public, anon, authenticated;

grant select on public.redator_organizadores to authenticated;
grant select on public.redator_reunioes to authenticated;
grant insert (instancia, titulo, data, hora, local_reuniao) on public.redator_reunioes to authenticated;
grant update (titulo, data, hora, local_reuniao) on public.redator_reunioes to authenticated;
grant select, insert, update, delete on public.redator_reuniao_acessos to authenticated;
grant select, delete on public.redator_reuniao_itens to authenticated;
grant insert (reuniao_id, tipo, titulo, descricao) on public.redator_reuniao_itens to authenticated;
grant update (tipo, titulo, descricao) on public.redator_reuniao_itens to authenticated;

create policy redator_consultar_organizacao on public.redator_organizadores for select to authenticated
using (email = (select redator_interno.email_confirmado()));

create policy redator_consultar_reuniao on public.redator_reunioes for select to authenticated
using (criada_por = (select auth.uid()) or redator_interno.papel(id) in ('edicao', 'leitura'));

create policy redator_criar_reuniao on public.redator_reunioes for insert to authenticated
with check (criada_por = (select auth.uid()) and instancia in (select o.instancia from public.redator_organizadores o));

create policy redator_editar_reuniao on public.redator_reunioes for update to authenticated
using (criada_por = (select auth.uid()))
with check (criada_por = (select auth.uid()));

create policy redator_consultar_acesso on public.redator_reuniao_acessos for select to authenticated
using (redator_interno.papel(reuniao_id) = 'dono' or email = (select redator_interno.email_confirmado()));

create policy redator_gerir_acessos on public.redator_reuniao_acessos for all to authenticated
using (redator_interno.papel(reuniao_id) = 'dono')
with check (redator_interno.papel(reuniao_id) = 'dono');

create policy redator_consultar_itens on public.redator_reuniao_itens for select to authenticated
using (redator_interno.papel(reuniao_id) in ('dono', 'edicao', 'leitura'));

create policy redator_editar_itens on public.redator_reuniao_itens for all to authenticated
using (redator_interno.papel(reuniao_id) in ('dono', 'edicao'))
with check (redator_interno.papel(reuniao_id) in ('dono', 'edicao'));

commit;

