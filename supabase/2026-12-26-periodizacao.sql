-- FitQuest — periodização de corrida + musculação (painel do personal)
-- Rodar UMA vez no Supabase: Dashboard > SQL Editor > colar tudo > Run.
-- Pode rodar de novo sem problema (tudo usa "if not exists"/"or replace").
--
-- O app (index.html) já funciona sem esta coluna: se ela faltar, a aba
-- "📈 Periodização" do personal avisa que não deu pra salvar e pede pra
-- rodar esta migração (mesmo padrão de todas as colunas opcionais —
-- ver FQ_COLUNAS_OPCIONAIS).
--
-- Não precisa de política de RLS nova: esta coluna vive na própria tabela
-- "alunos", que já tem as regras de linha de sempre (o aluno dono da linha,
-- o personal dele via alunos.personal_id = auth.uid(), e o admin). Quem já
-- pode ler/editar a ficha de um cliente passa a poder ler/editar o plano de
-- periodização dele também, sem regra extra.

-- 1) Coluna nova. Formato (rascunho OU aprovado):
--    {
--      "status": "rascunho" | "aprovado",
--      "entradas": { ...o que o personal preencheu no formulário... },
--      "semanas": { "Semana 1": {...}, ... },     -- prévia calculada
--      "checkins": { "3": {"feedback":"dificil","nota":"..."} },
--      "overrides": { "5": {"longRunKm":12} },
--      "geradoEm": "2026-12-26T12:00:00.000Z",
--      "aprovadoEm": null | "2026-12-27T09:00:00.000Z"
--    }
alter table public.alunos add column if not exists periodizacao_plano jsonb;

-- 2) Tamanho e formato: protege contra gravação direta pela API com a
--    chave pública (o app já valida antes de montar o objeto).
alter table public.alunos drop constraint if exists alunos_periodizacao_plano_formato;
alter table public.alunos add constraint alunos_periodizacao_plano_formato
  check (periodizacao_plano is null or (
    jsonb_typeof(periodizacao_plano) = 'object'
    and pg_column_size(periodizacao_plano) < 65536
  ));

-- Consulta opcional (mesma conta do painel), para ver direto no SQL Editor
-- quais clientes já têm plano de periodização e em que status:
-- select email, periodizacao_plano->>'status' as status,
--        periodizacao_plano->>'geradoEm' as gerado_em,
--        periodizacao_plano->>'aprovadoEm' as aprovado_em
--   from public.alunos
--  where periodizacao_plano is not null
--  order by aprovado_em nulls first, gerado_em desc;
