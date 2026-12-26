-- FitQuest — interpretação de avaliação (módulo interpretacao.js)
--
-- Duas tabelas novas, no mesmo padrão da periodização (ver
-- supabase/2026-12-26-planos-periodizacao.sql):
--
--   • avaliacoes_texto: observações em texto livre sobre um aluno — tanto o
--     próprio aluno quanto o personal podem escrever uma. É só um registro
--     (sem edição depois de enviado); o app usa isso como fonte, junto com a
--     avaliação física e a postural, pra montar o relatório de interpretação.
--
--   • avaliacoes_interpretadas: o relatório gerado — áreas identificadas (com
--     o motivo de cada uma), exercícios sugeridos e um resumo em texto. Fica
--     só no painel do personal: ele decide manualmente o que fazer, nada
--     entra automático no plano de treino do aluno.
--
-- Quem pode o quê (por enquanto o relatório é só seu, igual a periodização):
--   • avaliacoes_texto: o próprio aluno lê e grava só as observações dele
--     (liberado desde já — é só uma nota, sem risco); o admin (alunos.is_admin
--     = true) lê e grava de qualquer aluno; os outros personais, por enquanto,
--     NÃO (liberação na PARTE B);
--   • avaliacoes_interpretadas: só o admin lê e grava por enquanto (liberação
--     para os outros personais na PARTE B). O aluno NÃO lê o relatório — não
--     existe PARTE C aqui porque essa tela não é pra ele, por decisão de
--     produto (o relatório é só um apoio pro personal decidir manualmente).
--
-- COMO APLICAR
--   1) Dashboard > SQL Editor > colar a PARTE A inteira > Run.
--      Pode rodar de novo sem problema (tudo usa "if not exists"/"or replace").
--   2) Testar (PARTE C).
--   3) Só quando for liberar para os outros personais: rodar a PARTE B e mudar
--      INTERP_CONFIG.personais para true em interpretacao.js (num PR).
--
-- O app funciona sem estas tabelas: o painel só avisa que falta rodar a migração.

-- ═══════════════ PARTE A — tabelas, regras e permissões ═══════════════

-- ── avaliacoes_texto ──────────────────────────────────────────────────
create table if not exists public.avaliacoes_texto (
  id          uuid primary key default gen_random_uuid(),
  aluno_id    uuid not null,
  autor_id    uuid not null,
  autor_tipo  text not null,
  texto       text not null,
  criado_em   timestamptz not null default now()
);

alter table public.avaliacoes_texto drop constraint if exists avaliacoes_texto_autor_tipo;
alter table public.avaliacoes_texto add constraint avaliacoes_texto_autor_tipo
  check (autor_tipo in ('aluno', 'personal'));

alter table public.avaliacoes_texto drop constraint if exists avaliacoes_texto_formato;
alter table public.avaliacoes_texto add constraint avaliacoes_texto_formato
  check (char_length(texto) > 0 and char_length(texto) < 4000);

do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'alunos'
               and column_name = 'id' and data_type = 'uuid')
     and not exists (select 1 from pg_constraint where conname = 'avaliacoes_texto_aluno_fk') then
    alter table public.avaliacoes_texto
      add constraint avaliacoes_texto_aluno_fk
      foreign key (aluno_id) references public.alunos(id) on delete cascade;
  end if;
end $$;

create index if not exists avaliacoes_texto_aluno_idx on public.avaliacoes_texto (aluno_id, criado_em desc);

-- ── avaliacoes_interpretadas ──────────────────────────────────────────
create table if not exists public.avaliacoes_interpretadas (
  id                   uuid primary key default gen_random_uuid(),
  aluno_id             uuid not null,
  personal_id          uuid not null,                 -- quem gerou o relatório
  status               text not null default 'gerado',
  flags                jsonb not null,
  exercicios_sugeridos jsonb not null,
  resumo               text not null default '',
  fontes               jsonb not null default '{}'::jsonb,
  versao_logica        integer not null default 1,
  criado_em            timestamptz not null default now(),
  atualizado_em        timestamptz not null default now()
);

alter table public.avaliacoes_interpretadas drop constraint if exists avaliacoes_interpretadas_status;
alter table public.avaliacoes_interpretadas add constraint avaliacoes_interpretadas_status
  check (status in ('gerado'));

-- Formato e tamanho: o app já monta os objetos, isto protege contra gravação
-- direta pela API com a chave pública.
alter table public.avaliacoes_interpretadas drop constraint if exists avaliacoes_interpretadas_formato;
alter table public.avaliacoes_interpretadas add constraint avaliacoes_interpretadas_formato
  check (jsonb_typeof(flags) = 'array' and jsonb_typeof(exercicios_sugeridos) = 'array'
         and jsonb_typeof(fontes) = 'object'
         and pg_column_size(flags) < 65536 and pg_column_size(exercicios_sugeridos) < 65536
         and char_length(resumo) < 8192);

do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'alunos'
               and column_name = 'id' and data_type = 'uuid')
     and not exists (select 1 from pg_constraint where conname = 'avaliacoes_interpretadas_aluno_fk') then
    alter table public.avaliacoes_interpretadas
      add constraint avaliacoes_interpretadas_aluno_fk
      foreign key (aluno_id) references public.alunos(id) on delete cascade;
  end if;
end $$;

create index if not exists avaliacoes_interpretadas_aluno_idx on public.avaliacoes_interpretadas (aluno_id, criado_em desc);

-- Na edição: aluno, autor e data de criação nunca mudam; atualizado_em é do servidor.
create or replace function public.fq_interpretacao_protege()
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

drop trigger if exists fq_interpretacao_protege on public.avaliacoes_interpretadas;
create trigger fq_interpretacao_protege
  before update on public.avaliacoes_interpretadas
  for each row execute function public.fq_interpretacao_protege();

-- Quem está logado pode gerir (ler e gravar) a interpretação deste aluno?
-- Por enquanto: só o admin. (O parâmetro aluno já fica aqui para a versão da
-- PARTE B, que olha o personal de cada aluno.)
create or replace function public.fq_pode_gerir_avaliacao(aluno uuid)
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

revoke all on function public.fq_pode_gerir_avaliacao(uuid) from public, anon;
grant execute on function public.fq_pode_gerir_avaliacao(uuid) to authenticated;

-- RLS — avaliacoes_texto: o próprio aluno sempre pode ler/gravar as próprias
-- observações; quem gere a avaliação (hoje: só o admin) lê/grava as de
-- qualquer aluno vinculado.
alter table public.avaliacoes_texto enable row level security;

revoke all on table public.avaliacoes_texto from anon;
grant select, insert on table public.avaliacoes_texto to authenticated;

drop policy if exists "fq_avaliacoes_texto_ler" on public.avaliacoes_texto;
create policy "fq_avaliacoes_texto_ler"
  on public.avaliacoes_texto for select to authenticated
  using (aluno_id::text = auth.uid()::text or public.fq_pode_gerir_avaliacao(aluno_id));

drop policy if exists "fq_avaliacoes_texto_criar" on public.avaliacoes_texto;
create policy "fq_avaliacoes_texto_criar"
  on public.avaliacoes_texto for insert to authenticated
  with check (
    autor_id::text = auth.uid()::text
    and (
      (autor_tipo = 'aluno' and aluno_id::text = auth.uid()::text)
      or (autor_tipo = 'personal' and public.fq_pode_gerir_avaliacao(aluno_id))
    )
  );

-- RLS — avaliacoes_interpretadas: só quem gere a avaliação (hoje: só o
-- admin). O aluno não tem policy nenhuma aqui — pela API, a tabela volta
-- vazia para ele.
alter table public.avaliacoes_interpretadas enable row level security;

revoke all on table public.avaliacoes_interpretadas from anon;
grant select, insert, update on table public.avaliacoes_interpretadas to authenticated;

drop policy if exists "fq_interpretacao_ler_gestor" on public.avaliacoes_interpretadas;
create policy "fq_interpretacao_ler_gestor"
  on public.avaliacoes_interpretadas for select to authenticated
  using (public.fq_pode_gerir_avaliacao(aluno_id));

drop policy if exists "fq_interpretacao_criar" on public.avaliacoes_interpretadas;
create policy "fq_interpretacao_criar"
  on public.avaliacoes_interpretadas for insert to authenticated
  with check (personal_id::text = auth.uid()::text and public.fq_pode_gerir_avaliacao(aluno_id));

drop policy if exists "fq_interpretacao_editar" on public.avaliacoes_interpretadas;
create policy "fq_interpretacao_editar"
  on public.avaliacoes_interpretadas for update to authenticated
  using (public.fq_pode_gerir_avaliacao(aluno_id))
  with check (public.fq_pode_gerir_avaliacao(aluno_id));

-- ═══════════════ PARTE B — liberar para os outros personais (AINDA NÃO) ═══════════════
-- Rodar só quando for abrir o relatório de interpretação para os outros
-- personais. Cada personal aprovado passa a ler e gravar (texto e relatório)
-- dos alunos vinculados a ele (alunos.personal_id = id dele). O admin
-- continua vendo tudo.
--
-- create or replace function public.fq_pode_gerir_avaliacao(aluno uuid)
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

-- ═══════════════ PARTE C — testar ═══════════════
-- • Entrar como aluno > tela de Evolução > "+ Observação" > escrever e
--   enviar. Confirmar no SQL Editor:
--   select autor_tipo, texto from public.avaliacoes_texto order by criado_em desc;
-- • Entrar como admin > abrir o mesmo aluno > aba Treino > "🧠 Interpretar
--   Avaliação" > a observação do aluno aparece na lista > "Gerar relatório" >
--   o relatório é salvo e exibido.
-- • Entrar como outro personal: nada de interpretação aparece no painel (e,
--   pela API, as duas tabelas voltam vazias para ele enquanto a PARTE B não
--   for rodada).
-- • Conferir no SQL Editor:
--   select aluno_id, resumo, jsonb_array_length(flags) as n_flags
--     from public.avaliacoes_interpretadas order by criado_em desc;
