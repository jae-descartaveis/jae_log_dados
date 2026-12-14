-- Cadastro de Clientes (14/12/2026): nos Parâmetros, o perfil Cadastro marca quais itens da Nova solicitação são
-- obrigatórios. O que não está marcado é opcional.
--   * Campos: chave 'campos_obrigatorios' em cli_config, nomes separados por vírgula (lista em
--     src/lib/clientes/obrigatorios.ts). O padrão é o que o formulário já exigia: logradouro, número, bairro e UF.
--     Tipo, CNPJ/CPF, razão social, cidade e limite continuam sempre obrigatórios (o banco exige).
--   * Documentos: cada documento da lista exigida (PJ e PF) ganha o marcador obrigatorio. Marcado, a solicitação
--     só é enviada com pelo menos um arquivo nele. Começa tudo desmarcado (hoje nenhum anexo é exigido).
insert into public.cli_config (chave, valor, explicacao) values
  ('campos_obrigatorios', 'logradouro,endereco_numero,bairro,uf',
   'Campos da Nova solicitação marcados como obrigatórios nos Parâmetros, separados por vírgula. Os demais são opcionais.')
on conflict (chave) do nothing;

alter table public.cli_documentos_exigidos add column if not exists obrigatorio boolean not null default false;
