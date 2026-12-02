-- Agendamento, 02/12/2026: notas fiscais de entrada vindas da API de NF-e do Grupo JAE (contabilidade).
-- Objetivo: mostrar os itens da NF desde o agendamento, sem esperar a nota chegar no WMS.
-- A API não busca por número nem por chave, só lista por período; por isso as notas ficam aqui e as telas
-- leem do banco. Robô: scripts/agendamento/nfe-sincronizar.ts (GitHub Actions). Regras: src/lib/agendamento/nfe.ts.
-- Só as notas emitidas por terceiros para o grupo (Type = 1 na API). O XML bruto não é guardado (cerca de 9 KB
-- cada): file_id permite baixá-lo de novo para reprocessar.

create table ag_nfe (
  chave              text primary key check (chave ~ '^\d{44}$'),
  numero             int not null,
  serie              int,
  emissao            date not null,
  emitente_cnpj      text,
  emitente_nome      text,
  emitente_fantasia  text,
  destinatario_cnpj  text,
  destinatario_nome  text,
  natureza           text,
  valor              numeric(14,2),
  valor_produtos     numeric(14,2),
  frete              numeric(14,2),
  desconto           numeric(14,2),
  transportadora     text,
  volumes            numeric(14,3),
  peso_bruto         numeric(14,3),
  peso_liquido       numeric(14,3),
  observacoes        text,           -- infAdic/infCpl (às vezes traz o pedido)
  cancelada          boolean not null default false,
  file_id            text not null,  -- identificador do XML na API
  itens_em           timestamptz,    -- quando o XML foi lido; null = itens ainda não baixados
  erro               text,           -- último erro ao baixar/ler o XML
  atualizado_em      timestamptz not null default now()
);
create index ag_nfe_numero on ag_nfe (numero, emissao);
create index ag_nfe_pendentes on ag_nfe (emissao) where itens_em is null and not cancelada;

create table ag_nfe_itens (
  chave            text not null references ag_nfe (chave) on delete cascade,
  n_item           int not null,
  codigo           text,           -- prod/cProd (código do fornecedor)
  ean              text,
  ean_trib         text,
  descricao        text,
  ncm              text,
  cfop             text,
  unidade          text,           -- uCom
  quantidade       numeric(18,4),  -- qCom
  valor_unitario   numeric(18,6),  -- vUnCom
  valor            numeric(14,2),  -- vProd
  unidade_trib     text,
  quantidade_trib  numeric(18,4),
  pedido           text,           -- xPed: pedido de compra informado pelo fornecedor
  item_pedido      text,           -- nItemPed
  primary key (chave, n_item)
);

-- Uma linha por execução (robô ou botão da tela).
create table ag_nfe_sincronizacao (
  id           bigserial primary key,
  executado_em timestamptz not null default now(),
  origem       text not null,      -- 'robo' | 'tela'
  de           date not null,
  ate          date not null,
  encontradas  int not null default 0,   -- notas de fornecedor na API no período
  novas        int not null default 0,   -- dessas, quantas ainda não estavam no banco
  xmls         int not null default 0,   -- XMLs baixados e lidos
  erros        int not null default 0,
  erro         text
);

alter table ag_nfe enable row level security;
alter table ag_nfe_itens enable row level security;
alter table ag_nfe_sincronizacao enable row level security;
create policy leitura on ag_nfe for select using (papel_agendamento_atual() is not null);
create policy leitura on ag_nfe_itens for select using (papel_agendamento_atual() is not null);
create policy leitura on ag_nfe_sincronizacao for select using (papel_agendamento_atual() is not null);
-- Gravação só pelo servidor (chave secreta): sem política de escrita para usuários.
