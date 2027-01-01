-- FitQuest — planos de periodização (Planejador de periodização no painel)
--
-- Uma linha por plano. O personal (por enquanto só o admin, ver PERIOD_CONFIG
-- em periodizacao.js) gera o plano no painel e o app grava aqui:
--   • config: o que foi preenchido no formulário (objetivo, distância, nível,
--     datas, tempo de referência, foco, observações);
--   • plano: a periodização gerada, semana a semana (fases, deload, ritmos,
--     frequência de força);
--   • status: ativo, pausado ou concluido. Só um plano ativo por aluno.
--
-- Quem pode o quê depois disso (por enquanto o planejador é só seu):
--   • o admin (alunos.is_admin = true) lê e grava planos de qualquer aluno;
--   • os outros personais: NÃO leem nem gravam nada, nem pela API. A liberação
--     para eles está na PARTE B, para rodar só quando você decidir abrir;
--   • o próprio aluno: NÃO lê nada por enquanto. A leitura do aluno está na
--     PARTE C, para rodar só quando você liberar a periodização para os alunos;
--   • quem não está logado não vê nada.
--
-- COMO APLICAR
--   1) Dashboard > SQL Editor > colar a PARTE A inteira > Run.
--      Pode rodar de novo sem problema (tudo usa "if not exists"/"or replace").
--      Se você já tinha rodado a versão anterior desta PARTE A (a que deixava
--      os personais aprovados gerirem os próprios alunos), rode a PARTE A de
--      novo: ela troca a função de permissão e fecha esse acesso.
--   2) Testar (PARTE D).
--   3) Só quando for liberar para os outros personais: rodar a PARTE B e mudar
--      PERIOD_CONFIG.personais para true em periodizacao.js (num PR).
--   4) Só quando for liberar para os alunos: rodar a PARTE C e mudar
--      PERIOD_CONFIG.alunos para true em periodizacao.js (num PR).
--
-- O app funciona sem esta tabela: o painel só avisa que falta rodar a migração.

-- ═══════════════ PARTE A — tabela, regras e permissões ═══════════════

create table if not exists public.planos_periodizacao (
  id            uuid primary key default gen_random_uuid(),
  aluno_id      uuid not null,
  personal_id   uuid not null,                 -- quem criou o plano (personal ou admin)
  status        text not null default 'ativo',
  config        jsonb not null,
  plano         jsonb not null,
  data_inicio   date not null,
  data_fim      date not null,
  versao_logica integer not null default 1,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

alter table public.planos_periodizacao drop constraint if exists planos_periodizacao_status;
alter table public.planos_periodizacao add constraint planos_periodizacao_status
  check (status in ('ativo', 'pausado', 'concluido'));

alter table public.planos_periodizacao drop constraint if exists planos_periodizacao_datas;
alter table public.planos_periodizacao add constraint planos_periodizacao_datas
  check (data_fim > data_inicio);

-- Formato e tamanho: o app já monta os objetos, isto protege contra gravação
-- direta pela API com a chave pública.
alter table public.planos_periodizacao drop constraint if exists planos_periodizacao_formato;
alter table public.planos_periodizacao add constraint planos_periodizacao_formato
  check (jsonb_typeof(config) = 'object' and jsonb_typeof(plano) = 'object'
         and pg_column_size(config) < 8192 and pg_column_size(plano) < 262144);

-- Liga ao aluno e apaga os planos junto quando o aluno é excluído. Só é criada
-- se alunos.id for uuid (se não for, a tabela funciona igual, sem essa ligação).
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'alunos'
               and column_name = 'id' and data_type = 'uuid')
     and not exists (select 1 from pg_constraint where conname = 'planos_periodizacao_aluno_fk') then
    alter table public.planos_periodizacao
      add constraint planos_periodizacao_aluno_fk
      foreign key (aluno_id) references public.alunos(id) on delete cascade;
  end if;
end $$;

create index if not exists planos_periodizacao_aluno_idx on public.planos_periodizacao (aluno_id);
-- Só um plano ativo por aluno.
create unique index if not exists planos_periodizacao_um_ativo
  on public.planos_periodizacao (aluno_id) where status = 'ativo';

-- Na edição: aluno, autor e data de criação nunca mudam; atualizado_em é do servidor.
create or replace function public.fq_periodizacao_protege()
returns trigger
language plpgsql
as $$
begin
  new.aluno_id := old.aluno_id;
  new.personal_id := old.personal_id;
  new.criado_em := old.criado_em;
  new.atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists fq_periodizacao_protege on public.planos_periodizacao;
create trigger fq_periodizacao_protege
  before update on public.planos_periodizacao
  for each row execute function public.fq_periodizacao_protege();

-- Quem está logado pode gerir (ler e gravar) os planos deste aluno?
-- Por enquanto: só o admin. "security definer" para consultar alunos sem
-- depender das regras de leitura dela. (O parâmetro aluno já fica aqui para a
-- versão da PARTE B, que olha o personal de cada aluno.)
create or replace function public.fq_pode_gerir_periodizacao(aluno uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and aluno is not null
    and exists (select 1 from public.alunos a
                where a.id::text = auth.uid()::text and a.is_admin is true)
$$;

revoke all on function public.fq_pode_gerir_periodizacao(uuid) from public, anon;
grant execute on function public.fq_pode_gerir_periodizacao(uuid) to authenticated;

alter table public.planos_periodizacao enable row level security;

revoke all on table public.planos_periodizacao from anon;
grant select, insert, update, delete on table public.planos_periodizacao to authenticated;

drop policy if exists "fq_periodizacao_ler_gestor" on public.planos_periodizacao;
create policy "fq_periodizacao_ler_gestor"
  on public.planos_periodizacao for select to authenticated
  using (public.fq_pode_gerir_periodizacao(aluno_id));

drop policy if exists "fq_periodizacao_criar" on public.planos_periodizacao;
create policy "fq_periodizacao_criar"
  on public.planos_periodizacao for insert to authenticated
  with check (personal_id::text = auth.uid()::text and public.fq_pode_gerir_periodizacao(aluno_id));

drop policy if exists "fq_periodizacao_editar" on public.planos_periodizacao;
create policy "fq_periodizacao_editar"
  on public.planos_periodizacao for update to authenticated
  using (public.fq_pode_gerir_periodizacao(aluno_id))
  with check (public.fq_pode_gerir_periodizacao(aluno_id));

drop policy if exists "fq_periodizacao_apagar" on public.planos_periodizacao;
create policy "fq_periodizacao_apagar"
  on public.planos_periodizacao for delete to authenticated
  using (public.fq_pode_gerir_periodizacao(aluno_id));

-- ═══════════════ PARTE B — liberar para os outros personais (AINDA NÃO) ═══════════════
-- Rodar só quando for abrir o planejador para os outros personais. Cada
-- personal aprovado passa a ler e gravar os planos dos alunos vinculados a ele
-- (alunos.personal_id = id dele). Se o aluno trocar de personal, o antigo
-- deixa de ver os planos. O admin continua vendo tudo.
--
-- create or replace function public.fq_pode_gerir_periodizacao(aluno uuid)
-- returns boolean
-- language sql
-- stable
-- security definer
-- set search_path = public
-- as $$
--   select auth.uid() is not null and (
--     exists (select 1 from public.alunos a
--             where a.id::text = auth.uid()::text and a.is_admin is true)
--     or exists (select 1
--                  from public.alunos al
--                  join public.alunos p on p.id::text = auth.uid()::text
--                 where al.id::text = aluno::text
--                   and al.personal_id::text = auth.uid()::text
--                   and p.personal_status = 'aprovado')
--   )
-- $$;
--
-- Para voltar atrás: rodar de novo a função da PARTE A (só admin).

-- ═══════════════ PARTE C — liberar a leitura para o aluno (AINDA NÃO) ═══════════════
-- Rodar só quando for liberar a periodização para os alunos. O aluno só lê
-- os próprios planos; continua sem poder criar, editar ou apagar.
--
-- drop policy if exists "fq_periodizacao_ler_aluno" on public.planos_periodizacao;
-- create policy "fq_periodizacao_ler_aluno"
--   on public.planos_periodizacao for select to authenticated
--   using (aluno_id::text = auth.uid()::text);
--
-- Para voltar atrás: drop policy "fq_periodizacao_ler_aluno" on public.planos_periodizacao;

-- ═══════════════ PARTE D — testar ═══════════════
-- • Entrar como admin > abrir um aluno > aba Treino > "📅 Periodização" >
--   Novo plano > Gerar periodização > Salvar plano. O plano aparece na lista.
-- • Criar um segundo plano para o mesmo aluno: o primeiro fica Pausado.
-- • Entrar como aluno: nada de periodização aparece no app (e, pela API, a
--   tabela volta vazia para ele enquanto a PARTE C não for rodada).
-- • Entrar como outro personal: nada de periodização aparece no painel (e,
--   pela API, a tabela volta vazia para ele enquanto a PARTE B não for rodada).
-- • Conferir no SQL Editor:
--   select aluno_id, status, data_inicio, data_fim, plano->>'totalSemanas' as semanas
--     from public.planos_periodizacao order by criado_em desc;
