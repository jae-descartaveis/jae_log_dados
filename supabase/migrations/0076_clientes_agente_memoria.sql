-- Agente de crédito: memória retroativa do SIG (16/12/2026).
-- cli_credito_historico: clientes cadastrados no SIG (13/11 a 16/12/2026, códigos 39317 a 39510) com as condições que
-- o setor deu (limite, modo de cobrança, prazo) e os dados da Receita na data da importação. O agente usa como
-- referência de "como a JAE costuma cadastrar um cliente parecido" (regras.ts, perfilHistorico). Não é decisão de
-- crédito com parecer: é a condição final que ficou no SIG.
-- A carga inicial (176 clientes de 13/11 a 16/12/2026) vai junto com o código, em
-- src/lib/clientes/credito/historico-sig-2026-12.json; o agente junta o arquivo com esta tabela (a tabela vale por
-- cima). Novas importações entram na tabela.
-- Regras 14 a 18: padrões observados nessa base (ver docs na análise retroativa). Todas só limitam ou mandam para o
-- setor; nenhuma recusa.

create table public.cli_credito_historico (
  sig_cod integer primary key,
  cnpj text not null,
  raiz text generated always as (left(cnpj, 8)) stored,
  razao text not null default '',
  natureza text not null default '',
  porte text not null default '',
  capital_social numeric not null default 0,
  abertura date,
  cnae text not null default '',
  cnae_descricao text not null default '',
  uf text not null default '',
  ie_isento boolean not null default false,
  mei boolean not null default false,
  filial boolean not null default false,
  cadastrado_em date not null,
  limite numeric not null,
  modo_cobranca text not null default '',
  prazo text not null default '',
  vendedor_sig integer,
  grupo_sig integer,
  comprou boolean not null default false,
  saldo_devedor numeric not null default 0,
  origem text not null default 'sig_retro',
  importado_em timestamptz not null default now()
);
create index cli_credito_historico_raiz on public.cli_credito_historico (raiz);
create index cli_credito_historico_cnae on public.cli_credito_historico (left(cnae, 2));

alter table public.cli_credito_historico enable row level security;
create policy cli_credito_historico_ler on public.cli_credito_historico for select using (public.cli_meu_perfil() in ('cadastro', 'consulta'));
grant select on public.cli_credito_historico to authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant all on public.cli_credito_historico to service_role';
  end if;
end $$;

insert into public.cli_credito_regras (ordem, tipo_cliente, nome, fator, operador, valor, efeito, parametro, explicacao) values
  (14, 'PJ', 'MEI', 'receita.mei', '=', 'sim', 'limite_maximo', 1000, 'Padrão SIG (nov-dez/2026): MEI e empresário individual entram com até R$ 1.000, 80% à vista.'),
  (15, 'PJ', 'Empresa com menos de 1 ano', 'receita.idade_meses', '<', '12', 'limite_maximo', 2000, 'Padrão SIG: empresa nova a prazo teve mediana R$ 1.000 e 3/4 com até R$ 2.000.'),
  (16, 'PJ', 'Capital social até R$ 10.000', 'receita.capital_social', '<=', '10000', 'limite_maximo', 3000, 'Padrão SIG: capital até R$ 10 mil teve mediana R$ 1.000; acima de R$ 3.000 só cobrindo o 1º pedido.'),
  (17, 'todos', 'Pedido acima de R$ 5.000', 'pedido.limite_solicitado', '>', '5000', 'analista', null, 'Padrão SIG: só ~6% dos novos clientes passaram de R$ 5.000, sempre por exceção justificada.'),
  (18, 'todos', 'Limite pedido acima do usual para clientes parecidos', 'historico.acima_do_usual', '=', 'sim', 'analista', null, 'Pedido maior que 2x o limite mais alto usual (3º quartil) de clientes parecidos no SIG.');
