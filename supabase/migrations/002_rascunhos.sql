begin;

create table public.redator_reuniao_rascunhos (
    reuniao_id uuid not null references public.redator_reunioes(id) on delete cascade,
    usuario_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    dados jsonb not null check (jsonb_typeof(dados) = 'object'),
    versao integer not null default 1,
    primary key (reuniao_id, usuario_id)
);

create trigger redator_rascunho_versao before update on public.redator_reuniao_rascunhos
for each row execute function redator_interno.avancar_versao();

alter table public.redator_reuniao_rascunhos enable row level security;
revoke all on public.redator_reuniao_rascunhos from public, anon, authenticated;
grant select on public.redator_reuniao_rascunhos to authenticated;
grant insert (reuniao_id, dados) on public.redator_reuniao_rascunhos to authenticated;
grant update (dados) on public.redator_reuniao_rascunhos to authenticated;

create policy redator_rascunho_da_conta on public.redator_reuniao_rascunhos for all to authenticated
using (
    usuario_id = (select auth.uid())
    and redator_interno.papel(reuniao_id) in ('dono', 'edicao')
)
with check (
    usuario_id = (select auth.uid())
    and redator_interno.papel(reuniao_id) in ('dono', 'edicao')
);

commit;

