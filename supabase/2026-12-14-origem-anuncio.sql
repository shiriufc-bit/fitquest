-- FitQuest — origem do cadastro (qual anúncio trouxe cada aluno)
-- Rodar UMA vez no Supabase: Dashboard > SQL Editor > colar tudo > Run.
-- Pode rodar de novo sem problema (tudo usa "if not exists"/"or replace").
--
-- O app (index.html) já funciona sem esta coluna: se ela faltar, o cadastro
-- salva normalmente e só a origem fica de fora (ver FQ_COLUNAS_OPCIONAIS).

-- 1) Coluna nova. Exemplo do conteúdo:
--    {"utm_source":"meta","utm_medium":"paid_social","utm_campaign":"lancamento",
--     "utm_content":"v1-personal-no-bolso","fbclid":"...","chegada":"2026-12-20T13:05:00.000Z"}
alter table public.alunos add column if not exists origem jsonb;

-- 2) Tamanho e formato: o app já limpa os valores, isto protege contra
--    gravação direta pela API com a chave pública.
alter table public.alunos drop constraint if exists alunos_origem_formato;
alter table public.alunos add constraint alunos_origem_formato
  check (origem is null or (jsonb_typeof(origem) = 'object' and pg_column_size(origem) < 2048));

-- 3) Grava uma vez só: depois de preenchida no cadastro, nenhum update
--    (do aluno, do personal ou do painel) troca ou apaga a origem.
--    Vale também para o upsert do app (ON CONFLICT DO UPDATE dispara este gatilho).
create or replace function public.fq_origem_imutavel()
returns trigger
language plpgsql
as $$
begin
  if old.origem is not null and new.origem is distinct from old.origem then
    new.origem := old.origem;
  end if;
  return new;
end;
$$;

drop trigger if exists fq_origem_imutavel on public.alunos;
create trigger fq_origem_imutavel
  before update on public.alunos
  for each row execute function public.fq_origem_imutavel();

-- Consulta opcional (mesma conta do painel), para ver direto no SQL Editor:
-- select origem->>'utm_source'   as fonte,
--        origem->>'utm_campaign' as campanha,
--        origem->>'utm_content'  as anuncio,
--        count(*) as cadastros,
--        count(*) filter (where assinatura_status = 'ativa' or data_conversao is not null) as assinaram
--   from public.alunos
--  where origem is not null
--  group by 1, 2, 3
--  order by assinaram desc, cadastros desc;
