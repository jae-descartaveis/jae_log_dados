-- Cadastro de Clientes, robô do SIG2000 no computador de quem aciona (docs/clientes/ROBO_SIG.md).
-- O portal monta o plano de preenchimento; para os códigos de bairro e cidade da tela 1/11, usa os endereços dos
-- clientes do SIG agrupados por CEP + bairro (sem nome, documento ou endereço de cliente: só CEP, códigos e
-- contagem). Carga: npm run robo-sig -- --atualizar-enderecos (lê a rota clientes_enderecos do SIG e substitui tudo).
-- Só o servidor lê e grava (chave secreta); navegador não tem acesso.

create table public.cli_sig_enderecos (
  cep text not null,
  uf text not null default '',
  bairro text not null default '',
  bai int not null,
  cid int not null,
  rota text not null default '',
  qtd int not null check (qtd > 0),
  primary key (cep, uf, bairro, bai, cid, rota)
);

create index cli_sig_enderecos_cep on public.cli_sig_enderecos (cep text_pattern_ops);
create index cli_sig_enderecos_bairro on public.cli_sig_enderecos (bairro);

alter table public.cli_sig_enderecos enable row level security;
revoke all on public.cli_sig_enderecos from anon, authenticated;
