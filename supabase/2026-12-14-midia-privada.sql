-- FitQuest — pasta 'exercicios-midia' privada, com links temporários
-- (vídeos e fotos que os alunos gravam dos exercícios)
--
-- Quem pode abrir cada arquivo depois disso:
--   • o próprio aluno (a primeira pasta do arquivo é o e-mail dele);
--   • o personal dele (alunos.personal_id = id do personal);
--   • o admin (alunos.is_admin = true);
--   • qualquer aluno logado, SÓ quando o arquivo é uma demonstração oficial
--     (está na tabela gifs_extras). Sem isso, as demonstrações oficiais que
--     vieram de gravações sumiriam para todo mundo. Para tirar essa exceção,
--     apague a última linha da função fq_pode_ver_midia (a do gifs_extras).
-- Quem não estiver logado não abre nada.
--
-- ORDEM PARA APLICAR (não pule a ordem, senão os vídeos somem do app):
--   1) Fazer o merge do PR e esperar o site atualizar no GitHub Pages
--      (o app novo já pede links temporários e continua funcionando com a
--      pasta ainda pública).
--   2) Dashboard > SQL Editor > colar a PARTE A inteira > Run.
--      Pode rodar de novo sem problema (tudo usa "or replace"/"if exists").
--   3) Rodar a consulta da PARTE B e apagar as regras antigas de leitura
--      da pasta, se houver (explicado lá).
--   4) Tornar a pasta privada (PARTE C): Storage > exercicios-midia >
--      Edit bucket > desligar "Public bucket" > Save.
--   5) Testar (PARTE D). Se algo der errado, a volta é ligar "Public
--      bucket" de novo: nada é apagado em nenhum passo.

-- ═══════════════ PARTE A — regras de leitura ═══════════════

-- Tira o caminho do arquivo de dentro do link guardado no cadastro
-- (".../storage/v1/object/public/exercicios-midia/<caminho>").
create or replace function public.fq_midia_caminho(url text)
returns text
language sql
immutable
as $$
  select replace(replace(replace(
    regexp_replace(split_part(split_part(coalesce(url, ''), '?', 1), '#', 1),
      '^.*/storage/v1/object/(public|sign|authenticated)/exercicios-midia/', ''),
    '%40', '@'), '%2B', '+'), '%20', ' ')
$$;

-- Quem está logado pode abrir este arquivo?
-- "security definer" para consultar alunos/gifs_extras sem depender das
-- regras de leitura dessas tabelas.
create or replace function public.fq_pode_ver_midia(caminho text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and (
    -- 1) dono do arquivo: a primeira pasta é o e-mail do aluno
    lower(split_part(caminho, '/', 1)) = lower(coalesce(auth.jwt() ->> 'email', ''))
    -- 2) admin
    or exists (select 1 from public.alunos a
               where a.id::text = auth.uid()::text and a.is_admin is true)
    -- 3) personal do aluno dono do arquivo
    or exists (select 1 from public.alunos a
               where lower(a.email) = lower(split_part(caminho, '/', 1))
                 and a.personal_id::text = auth.uid()::text)
    -- 4) demonstração oficial (vale para todos os alunos logados)
    or exists (select 1 from public.gifs_extras g
               where public.fq_midia_caminho(g.url) = caminho)
  )
$$;

revoke all on function public.fq_pode_ver_midia(text) from public, anon;
grant execute on function public.fq_pode_ver_midia(text) to authenticated;

-- A regra em si: só lê (e só gera link temporário) quem passar no teste acima.
drop policy if exists "fq_midia_leitura_restrita" on storage.objects;
create policy "fq_midia_leitura_restrita"
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'exercicios-midia' and public.fq_pode_ver_midia(name));

-- ═══════════════ PARTE B — regras antigas de leitura ═══════════════
-- Regras do Storage se somam: se existir uma regra antiga deixando qualquer
-- pessoa ler a pasta, ela continua valendo e a pasta privada não fecha nada.
-- Rode esta consulta e veja as linhas com cmd = SELECT que falam de
-- 'exercicios-midia' (ou que não citam pasta nenhuma):
--
-- select policyname, cmd, roles, qual
--   from pg_policies
--  where schemaname = 'storage' and tablename = 'objects'
--  order by cmd, policyname;
--
-- Para cada uma dessas que NÃO seja "fq_midia_leitura_restrita", apague
-- trocando NOME_DA_REGRA pelo nome que apareceu:
--
-- drop policy "NOME_DA_REGRA" on storage.objects;
--
-- Cuidado: não apague regras de INSERT/UPDATE (são as que deixam o aluno
-- enviar a gravação) nem regras de outras pastas (correcoes-video,
-- avaliacoes-postura, documentos-cref, avaliacoes-pdf).

-- ═══════════════ PARTE C — tornar a pasta privada ═══════════════
-- Pelo painel (Storage > exercicios-midia > Edit bucket > desligar
-- "Public bucket") ou rodando a linha abaixo sem os dois tracinhos:
--
-- update storage.buckets set public = false where id = 'exercicios-midia';
--
-- Para voltar atrás:  update storage.buckets set public = true where id = 'exercicios-midia';

-- ═══════════════ PARTE D — testar ═══════════════
-- • Entrar como um aluno que gravou um exercício: o vídeo dele aparece.
-- • Entrar como o personal desse aluno: ele também consegue ver o vídeo.
-- • Entrar como admin: "🎬 Vídeos dos Alunos" mostra tudo.
-- • Abrir um link antigo ".../object/public/exercicios-midia/..." numa aba
--   anônima: tem que dar erro (antes abria para qualquer pessoa).
