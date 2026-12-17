// Testes do banco do Cadastro de Clientes (migrações 0054, 0058 a 0065, 0068 a 0071) num Postgres em memória (PGlite), sem tocar no Supabase.
// Imita só o necessário: papéis anon/authenticated, auth.users, auth.uid(), a tabela perfis do portal e o esquema storage.
//
//   npm install --no-save @electric-sql/pglite
//   node scripts/clientes/testar-banco.mjs
//
// Veio do pacote entregue pelo Kaique (105 testes, mesmas regras do protótipo), adaptado aos nomes cli_ e ao acesso
// por perfis.papel_clientes (admin = Cadastro, operador = Vendedor, leitor = Consulta).

import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const aqui = dirname(fileURLToPath(import.meta.url));
const migracao = (n) => readFileSync(join(aqui, '..', '..', 'supabase', 'migrations', n), 'utf8');
const db = new PGlite();

await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table public.ag_notificacoes (id bigint generated always as identity primary key, usuario_id uuid not null references auth.users (id) on delete cascade,
    tipo text not null, titulo text not null, texto text not null default '', link text, criado_em timestamptz not null default now(), lida_em timestamptz,
    sistema text not null default 'agendamento' check (sistema in ('agendamento', 'fiscal')));
  alter table public.ag_notificacoes enable row level security;
  create policy leitura on public.ag_notificacoes for select using (usuario_id = auth.uid());
  grant select on public.ag_notificacoes to authenticated;
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner_id text, created_at timestamptz default now());
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable
    as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  grant usage on schema auth, storage, public to anon, authenticated;
  grant select, insert, delete on storage.objects to authenticated;
  -- O mínimo da tabela de perfis do portal (migrações 0001 e 0018).
  create type papel_usuario as enum ('admin', 'operador', 'leitor');
  create table public.perfis (id uuid primary key references auth.users (id), nome text not null, papel papel_usuario not null default 'leitor',
    ativo boolean not null default true, administrador boolean not null default false);
`);
await db.exec(migracao('0054_clientes.sql'));
await db.exec(migracao('0058_clientes_documentos_adicionais.sql'));
await db.exec(migracao('0059_clientes_dados_sig.sql'));
await db.exec(migracao('0060_clientes_aprovacao_sig.sql'));
await db.exec(migracao('0061_clientes_enderecos_sig.sql'));
await db.exec(migracao('0062_clientes_arquivo.sql'));
await db.exec(migracao('0063_clientes_notificacoes.sql'));
await db.exec(migracao('0064_clientes_excluir.sql'));
await db.exec(migracao('0065_clientes_guarda_180.sql'));
await db.exec(migracao('0068_clientes_campos_obrigatorios.sql'));
await db.exec(migracao('0069_clientes_ficha_sig.sql'));
await db.exec(migracao('0070_clientes_grupo_sig.sql'));
await db.exec(migracao('0071_clientes_agente_credito.sql'));
await db.exec(migracao('0077_clientes_etapa_fiscal.sql'));
await db.exec(migracao('0078_clientes_fluxo_fiscal.sql'));
// Os testes antigos rodam sem a etapa do Fiscal (0078); ela é testada no fim.
await db.exec("update cli_config set valor = 'nao' where chave = 'etapa_fiscal'");
const FICHA = JSON.stringify({ atividade: 'revendas', grau_risco: 'a', tipo_contribuinte: 'Todos/CONTRB', cst: '0 - Contribuinte do Imposto', isento_pis_cofins: 'Não', vencimento_limite: '2052-05-23', grupo_clientes: '177' });

const ANA = '00000000-0000-4000-8000-00000000000a', BIA = '00000000-0000-4000-8000-00000000000b';
const CARLA = '00000000-0000-4000-8000-00000000000c', DIR = '00000000-0000-4000-8000-00000000000d';
const EX = '00000000-0000-4000-8000-00000000000e', FORA = '00000000-0000-4000-8000-00000000000f';
await db.exec(`
  insert into auth.users values ('${ANA}','ana@vend.com'), ('${BIA}','bia@vend.com'), ('${CARLA}','carla@jae.com'), ('${DIR}','dir@jae.com'), ('${EX}','ex@vend.com'), ('${FORA}','fora@jae.com');
  insert into public.perfis (id, nome, papel_clientes, ativo) values
    ('${ANA}','Ana Vendedora','operador',true), ('${BIA}','Bia Vendedora','operador',true),
    ('${CARLA}','Carla Cadastro','admin',true), ('${DIR}','Diretor','leitor',true),
    ('${EX}','Ex Vendedor','operador',false), ('${FORA}','Outro Sistema',null,true);
`);

let total = 0;
const falhas = [];
const ok = (cond, nome) => { total++; if (!cond) falhas.push(nome); };
const igual = (a, b, nome) => ok(a === b, `${nome} (esperado ${String(b)}, veio ${String(a)})`);

// Roda um SQL como um usuário logado (papel authenticated + auth.uid()). uid nulo = visitante sem login (anon).
async function como(uid, sql, params = []) {
  await db.exec(`set role ${uid ? 'authenticated' : 'anon'}; select set_config('request.jwt.claim.sub', '${uid || ''}', false);`);
  try { return { ok: true, linhas: (await db.query(sql, params)).rows }; }
  catch (e) { return { ok: false, erro: e.message }; }
  finally { await db.exec('reset role'); }
}
const admin = async (sql, params = []) => (await db.query(sql, params)).rows;
const sol = async (uid, id) => (await como(uid, 'select * from cli_solicitacoes where id = $1', [id])).linhas?.[0];

// --- endereços do SIG para o robô (0061): só o servidor
await admin(`insert into cli_sig_enderecos values ('20961100','RJ','SAMPAIO',12282,7043,'005',8)`);
igual((await como(CARLA, 'select count(*) from cli_sig_enderecos')).ok, false, 'navegador não lê os endereços do SIG');
igual((await como(null, 'select count(*) from cli_sig_enderecos')).ok, false, 'visitante não lê os endereços do SIG');
igual((await admin(`select count(*)::int n from cli_sig_enderecos where cep like '20961%'`))[0].n, 1, 'busca pela região do CEP');

// --- validação de documento
const valido = async (t, d) => (await admin('select public.cli_doc_valido($1, $2) v', [t, d]))[0].v;
ok(await valido('PJ', '11222333000181'), 'CNPJ válido');
ok(!(await valido('PJ', '11222333000182')), 'CNPJ com dígito errado');
ok(!(await valido('PJ', '00000000000000')), 'CNPJ repetido');
ok(await valido('PJ', '12ABC34501DE35'), 'CNPJ alfanumérico válido');
ok(await valido('PF', '52998224725'), 'CPF válido');
ok(!(await valido('PF', '52998224724')), 'CPF com dígito errado');
igual((await admin('select public.cli_moeda(1234567.5) m'))[0].m, 'R$ 1.234.567,50', 'formato de moeda');

// --- criação
const base = { tipo: 'PJ', doc: '11.222.333/0001-81', razao: 'Mercado Boa Vista Ltda', cidade: 'Rio de Janeiro/RJ', limite_solicitado: 5000, condicao_solicitada: '28 dias',
  inscricao_estadual: '12.345.678', referencias: [{ empresa: 'Atacado Um', telefone: '21 2222-3333' }, { empresa: 'Distribuidora Dois', telefone: '21 3333-4444' }] };
const criar = (uid, p) => como(uid, 'select public.cli_criar_solicitacao($1::jsonb) id', [JSON.stringify(p)]);
igual((await criar(null, base)).ok, false, 'visitante sem login não cria');
igual((await criar(EX, base)).ok, false, 'usuário inativo não cria');
igual((await criar(DIR, base)).ok, false, 'perfil consulta não cria');
ok(/CNPJ inválido/.test((await criar(ANA, { ...base, doc: '123' })).erro), 'CNPJ inválido barra');
ok(/limite/.test((await criar(ANA, { ...base, limite_solicitado: null })).erro), 'sem limite barra');
ok(/Valor inválido/.test((await criar(ANA, { ...base, limite_solicitado: 'abc' })).erro), 'limite não numérico barra');
const r1 = await criar(ANA, base);
igual(r1.ok, true, 'vendedor cria');
const S1 = r1.linhas[0].id;
let s = await sol(ANA, S1);
igual(s.numero, 1, 'numeração começa em 1');
igual(s.etapa, 'recebida', 'etapa inicial');
igual(s.doc, '11222333000181', 'CNPJ guardado só com números');
igual((await admin('select public.cli_codigo(1) c'))[0].c, 'CAD-0001', 'código CAD-0001');
let avisos = await admin('select * from cli_avisos order by id');
igual(avisos.length, 1, 'aviso de solicitação nova enfileirado');
igual(avisos[0].destinatarios.join(), 'carla@jae.com', 'aviso vai para o perfil cadastro');
ok(/Já existe a solicitação CAD-0001/.test((await criar(BIA, base)).erro), 'CNPJ com solicitação em andamento barra duplicidade');
const r2 = await criar(CARLA, { tipo: 'PF', doc: '529.982.247-25', razao: 'João da Silva', cidade: 'Niterói/RJ', limite_solicitado: 800, vendedor_id: BIA });
igual(r2.ok, true, 'cadastro cria em nome do vendedor');
const S2 = r2.linhas[0].id;
igual((await sol(CARLA, S2)).vendedor_id, BIA, 'vendedor da solicitação é o indicado');

// --- visibilidade (RLS)
const conta = async (uid, tabela) => (await como(uid, `select count(*)::int n from ${tabela}`)).linhas?.[0].n;
igual(await conta(ANA, 'cli_solicitacoes'), 1, 'vendedor vê só as suas');
igual(await conta(BIA, 'cli_solicitacoes'), 1, 'outro vendedor vê só a criada em seu nome');
igual(await conta(CARLA, 'cli_solicitacoes'), 2, 'cadastro vê todas');
igual(await conta(DIR, 'cli_solicitacoes'), 2, 'consulta vê todas');
igual(await conta(EX, 'cli_solicitacoes'), 0, 'inativo não vê nada');
igual((await como(null, 'select count(*) from cli_solicitacoes')).ok, false, 'visitante sem login não lê a tabela');
igual((await como(ANA, 'select count(*) from cli_avisos')).ok, false, 'ninguém lê a fila de avisos pelo navegador');
igual((await como(ANA, `update cli_solicitacoes set etapa = 'aprovada', limite_aprovado = 99999 where id = $1`, [S1])).ok, false, 'vendedor não altera a tabela direto');
igual((await como(CARLA, `update cli_solicitacoes set etapa = 'aprovada' where id = $1`, [S1])).ok, false, 'nem o cadastro altera a tabela direto');
igual((await como(ANA, `insert into cli_historico (solicitacao_id, autor_id, autor_nome, perfil, evento) values ($1, $2, 'x', 'cadastro', 'x')`, [S1, ANA])).ok, false, 'ninguém forja histórico');
igual((await como(ANA, 'select public._cli_emails_cadastro()')).ok, false, 'funções internas não são chamáveis');
igual(await conta(ANA, 'cli_historico'), 1, 'vendedor vê o histórico só das suas');

// --- arquivos
const arq = (uid, id, doc, nome, caminho, tam = 1000) => como(uid, 'select public.cli_registrar_arquivo($1, $2, $3, $4, $5) id', [id, doc, nome, caminho, tam]);
ok(/Tipo de arquivo/.test((await arq(ANA, S1, 'Cartão CNPJ', 'virus.exe', `${S1}/a.exe`)).erro), 'extensão não aceita');
ok(/não encontrada/.test((await arq(BIA, S1, 'Cartão CNPJ', 'c.pdf', `${S1}/b.pdf`)).erro), 'não anexa em solicitação de outro');
igual((await arq(DIR, S1, 'Cartão CNPJ', 'c.pdf', `${S1}/c.pdf`)).ok, false, 'consulta não anexa');
ok(/10 MB/.test((await arq(ANA, S1, 'Cartão CNPJ', 'c.pdf', `${S1}/d.pdf`, 11 * 1024 * 1024)).erro), 'arquivo grande barra');
ok(/Caminho/.test((await arq(ANA, S1, 'Cartão CNPJ', 'c.pdf', `${S2}/e.pdf`)).erro), 'caminho de outra solicitação barra');
igual((await arq(ANA, S1, 'Cartão CNPJ', '../../cartao cnpj.pdf', `${S1}/f.pdf`)).ok, true, 'vendedor registra arquivo');
let arqs = (await como(ANA, 'select * from cli_arquivos where solicitacao_id = $1 order by enviado_em', [S1])).linhas;
ok(!/[\\/]/.test(arqs[0].nome), 'nome do arquivo sem barras');
const estadoDoc = async (id, nome) => (await admin('select estado from cli_solicitacao_documentos where solicitacao_id = $1 and nome = $2', [id, nome]))[0]?.estado;
igual(await estadoDoc(S1, 'Cartão CNPJ'), 'recebido', 'documento fica como enviado');
await arq(ANA, S1, 'Documento inventado', 'foto.JPG', `${S1}/g.jpg`);
igual((await admin(`select documento from cli_arquivos where caminho = $1`, [`${S1}/g.jpg`]))[0].documento, 'Outros documentos', 'documento fora da lista vai para Outros');

// --- storage (políticas)
const subir = (uid, nome) => como(uid, `insert into storage.objects (bucket_id, name) values ('clientes-documentos', $1)`, [nome]);
igual((await subir(ANA, `${S1}/x.pdf`)).ok, true, 'vendedor envia ao bucket na própria solicitação');
igual((await subir(BIA, `${S1}/y.pdf`)).ok, false, 'vendedor não envia ao bucket na solicitação de outro');
igual((await subir(DIR, `${S1}/z.pdf`)).ok, false, 'consulta não envia ao bucket');
igual((await subir(ANA, `solto.pdf`)).ok, false, 'arquivo fora de pasta de solicitação barra');
igual((await como(ANA, 'select count(*)::int n from storage.objects')).linhas[0].n, 0, 'vendedor não baixa arquivos');
igual((await como(CARLA, 'select count(*)::int n from storage.objects')).linhas[0].n, 1, 'cadastro baixa arquivos');

// --- fluxo
const rpc = (uid, fn, ...args) => como(uid, `select public.cli_${fn}(${args.map((_, i) => '$' + (i + 1)).join(', ')})`, args);
igual((await rpc(ANA, 'aprovar', S1, 99999)).ok, false, 'vendedor não aprova');
igual((await rpc(DIR, 'aprovar', S1, 99999)).ok, false, 'consulta não aprova');
igual((await rpc(ANA, 'marcar_documento', S1, 'Cartão CNPJ', 'ok')).ok, false, 'vendedor não confere documento');
igual((await rpc(ANA, 'responder_pendencia', S1, 'x')).ok, false, 'responder só quando há pendência');
igual((await rpc(CARLA, 'iniciar_analise', S1)).ok, true, 'iniciar análise');
s = await sol(CARLA, S1);
igual(s.etapa, 'em_analise', 'etapa em análise');
igual(s.responsavel_id, CARLA, 'responsável definido');
igual((await rpc(CARLA, 'iniciar_analise', S1)).ok, false, 'não inicia duas vezes');
await rpc(CARLA, 'marcar_documento', S1, 'Cartão CNPJ', 'ok');
igual(await estadoDoc(S1, 'Cartão CNPJ'), 'ok', 'cadastro confere documento');
ok(/quando o cadastro devolver/.test((await arq(ANA, S1, 'Cartão CNPJ', 'outro.pdf', `${S1}/h0.pdf`)).erro), 'vendedor não anexa com a solicitação em análise (0058)');
igual((await subir(ANA, `${S1}/h1.pdf`)).ok, false, 'nem envia ao bucket com a solicitação em análise (0058)');
await arq(CARLA, S1, 'Cartão CNPJ', 'outro.pdf', `${S1}/h.pdf`);
igual(await estadoDoc(S1, 'Cartão CNPJ'), 'ok', 'novo envio não desfaz a conferência');
await rpc(CARLA, 'marcar_documento', S1, 'Referências comerciais', 'na');
await rpc(CARLA, 'marcar_documento', S1, 'Referências comerciais', 'falta');
igual(await estadoDoc(S1, 'Referências comerciais'), undefined, 'voltar para falta remove a marcação');
await admin('delete from cli_avisos');
ok(/Descreva/.test((await rpc(CARLA, 'pedir_documentos', S1, ' ')).erro), 'pedir exige texto');
igual((await rpc(CARLA, 'pedir_documentos', S1, 'Falta o contrato social.')).ok, true, 'pedir documentos');
igual((await sol(ANA, S1)).etapa, 'aguardando_documentos', 'etapa aguardando documentos');
igual((await sol(ANA, S1)).pendencia, 'Falta o contrato social.', 'vendedor vê a pendência');
igual((await admin('select destinatarios from cli_avisos'))[0].destinatarios.join(), 'ana@vend.com', 'vendedor avisado da pendência');
igual((await arq(ANA, S1, 'Contrato social e última alteração', 'contrato.pdf', `${S1}/h2.pdf`)).ok, true, 'vendedor anexa quando devolvida (0058)');
await admin('delete from cli_avisos');
igual((await rpc(ANA, 'responder_pendencia', S1, 'Anexei.')).ok, true, 'vendedor responde');
s = await sol(ANA, S1);
igual(s.etapa, 'em_analise', 'resposta devolve para análise');
igual(s.pendencia, '', 'pendência limpa');
igual((await admin('select destinatarios from cli_avisos'))[0].destinatarios.join(), 'carla@jae.com', 'responsável avisado da resposta');
igual((await rpc(CARLA, 'marcar_cadastrado', S1, '123')).ok, false, 'não lança no SIG antes de aprovar');
igual((await rpc(CARLA, 'aprovar', S1, null)).ok, false, 'aprovar exige limite');
igual((await rpc(CARLA, 'aprovar', S1, -1)).ok, false, 'limite negativo barra');
igual((await rpc(CARLA, 'aprovar', S1, 3000, '21 dias', 'Serasa ok.')).ok, false, 'aprovar exige os campos do SIG');
igual((await rpc(CARLA, 'aprovar', S1, 3000, '21 dias', '', 'BLT', '', 242)).ok, false, 'aprovar exige o prazo do SIG');
igual((await rpc(CARLA, 'aprovar', S1, 3000, '21 dias', '', 'BLT', '021', null)).ok, false, 'aprovar exige o vendedor do SIG');
igual((await rpc(CARLA, 'aprovar', S1, 3000, '21 dias', '', 'BOLETO', '021', 242)).ok, false, 'modo de cobrança é o código (até 4)');
igual((await rpc(CARLA, 'aprovar', S1, 3000, '21 dias', 'Serasa ok.', 'blt', '021', 242)).ok, false, 'aprovar exige a atividade (0069)');
igual((await rpc(CARLA, 'aprovar', S1, 3000, '21 dias', '', 'BLT', '021', 242, JSON.stringify({ atividade: 'REVENDAS', grau_risco: 'Z' }))).ok, false, 'grau de risco fora da lista barra');
igual((await rpc(CARLA, 'aprovar', S1, 3000, '21 dias', '', 'BLT', '021', 242, JSON.stringify({ atividade: 'REVENDAS', vencimento_limite: '2052-02-31' }))).ok, false, 'vencimento inexistente barra');
igual((await rpc(CARLA, 'aprovar', S1, 3000, '21 dias', '', 'BLT', '021', 242, JSON.stringify({ atividade: 'REVENDAS', grupo_clientes: 'abc' }))).ok, false, 'grupo de clientes é código (0070)');
igual((await rpc(CARLA, 'aprovar', S1, 3000, '21 dias', '', 'BLT', '021', 242, JSON.stringify({ atividade: 'REVENDAS', grupo_clientes: '0' }))).ok, false, 'grupo 0 barra (0070)');
igual((await rpc(CARLA, 'aprovar', S1, 3000, '21 dias', 'Serasa ok.', 'blt', '021', 242, FICHA)).ok, true, 'aprovar');
s = await sol(ANA, S1);
igual(s.etapa, 'aprovada', 'etapa aprovada');
igual(Number(s.limite_aprovado), 3000, 'vendedor vê o limite aprovado');
igual(s.sig_modo_cobranca + '|' + s.sig_prazo_pagamento + '|' + s.sig_vendedor, 'BLT|021|242', 'campos do SIG gravados (modo em maiúsculas)');
igual(s.sig_ficha.atividade + '|' + s.sig_ficha.grau_risco + '|' + s.sig_ficha.vencimento_limite, 'REVENDAS|A|2052-05-23', 'ficha do SIG gravada (0069)');
igual(s.sig_ficha.grupo_clientes, '177', 'grupo de clientes gravado (0070)');
igual((await como(CARLA, 'select count(*) from cli_sig_grupos')).ok, false, 'navegador não lê os grupos do SIG (0070)');
igual((await admin(`select detalhe from cli_historico where solicitacao_id = $1 and evento = 'Aprovada'`, [S1]))[0]?.detalhe.includes('cobrança BLT, prazo 021, vendedor 242'), true, 'histórico mostra os campos do SIG');
igual(await conta(ANA, 'cli_pareceres'), 0, 'vendedor não vê o parecer interno');
igual(await conta(CARLA, 'cli_pareceres'), 1, 'cadastro vê o parecer');
igual(await conta(DIR, 'cli_pareceres'), 1, 'consulta vê o parecer');
igual((await rpc(CARLA, 'recusar', S1, 'x')).ok, false, 'não recusa depois de aprovada');
igual((await arq(ANA, S1, 'Cartão CNPJ', 'x.pdf', `${S1}/i.pdf`)).ok, false, 'vendedor não anexa depois de decidida');
igual((await arq(CARLA, S1, 'Cartão CNPJ', 'x.pdf', `${S1}/j.pdf`)).ok, true, 'cadastro ainda anexa em aprovada');
igual((await rpc(CARLA, 'marcar_cadastrado', S1, '45210')).ok, true, 'cadastrada no SIG');
s = await sol(ANA, S1);
igual(s.etapa, 'cadastrada_sig', 'etapa cadastrada no SIG');
igual(s.codigo_sig, '45210', 'código do SIG');
igual((await rpc(CARLA, 'reabrir', S1, 'x')).ok, false, 'não reabre depois de cadastrada');
igual((await rpc(CARLA, 'marcar_documento', S1, 'Cartão CNPJ', 'na')).ok, false, 'não marca documento depois de cadastrada');
const r3 = await criar(BIA, base);
igual(r3.ok, true, 'CNPJ já concluído pode ter nova solicitação');

igual((await rpc(CARLA, 'recusar', S2, 'Restrição no CPF.')).ok, true, 'recusar direto da etapa recebida');
igual((await sol(BIA, S2)).motivo_recusa, 'Restrição no CPF.', 'vendedor vê o motivo');
igual((await rpc(CARLA, 'reabrir', S2, 'Cliente regularizou.')).ok, true, 'reabrir');
s = await sol(CARLA, S2);
igual(s.etapa, 'em_analise', 'reaberta volta para análise');
igual(s.decidida_em, null, 'reabrir limpa a decisão');
igual((await rpc(DIR, 'comentar', S2, 'Acompanhar.')).ok, true, 'consulta pode comentar');
igual((await rpc(ANA, 'comentar', S2, 'x')).ok, false, 'vendedor não comenta na solicitação de outro');
ok((await conta(CARLA, 'cli_historico')) >= 12, 'histórico registra os eventos');

// Reabrir quando o CNPJ já tem outra solicitação em andamento
await rpc(CARLA, 'recusar', r3.linhas[0].id, 'teste');
const r4 = await criar(ANA, base);
ok(/Já existe outra solicitação/.test((await rpc(CARLA, 'reabrir', r3.linhas[0].id, 'x')).erro), 'reabrir barra se o CNPJ já tem outra em andamento');
igual(r4.ok, true, 'recusada libera o CNPJ para nova solicitação');

// --- documentos incluídos na solicitação (0058)
const adicionais = async (id) => (await como(CARLA, 'select nome from cli_documentos_adicionais where solicitacao_id = $1 order by nome', [id])).linhas.map((l) => l.nome);
ok(/já está nesta solicitação/.test((await criar(ANA, { ...base, doc: '06990590000123', documentos: ['cartão cnpj'] })).erro), 'não inclui documento que já está na lista');
ok(/2 a 80/.test((await criar(ANA, { ...base, doc: '06990590000123', documentos: ['x'] })).erro), 'título curto barra');
igual((await como(CARLA, `select count(*)::int n from cli_solicitacoes where doc = '06990590000123'`)).linhas[0].n, 0, 'erro no documento desfaz a criação');
ok(/já está nesta solicitação/.test((await criar(ANA, { ...base, doc: '06990590000123', documentos: ['Alvará de funcionamento', ' Alvará  de funcionamento '] })).erro), 'título repetido barra');
const r7 = await criar(ANA, { ...base, doc: '06990590000123', documentos: ['Alvará de funcionamento'] });
igual(r7.ok, true, 'vendedor cria com documento incluído');
const S7 = r7.linhas[0].id;
igual((await adicionais(S7)).join(), 'Alvará de funcionamento', 'documento incluído vira linha da solicitação');
igual((await como(ANA, 'select count(*)::int n from cli_documentos_adicionais where solicitacao_id = $1', [S7])).linhas[0].n, 1, 'vendedor vê os documentos incluídos');
igual((await como(BIA, 'select count(*)::int n from cli_documentos_adicionais')).linhas[0].n, 0, 'outro vendedor não vê');
await arq(ANA, S7, 'Alvará de funcionamento', 'alvara.pdf', `${S7}/k.pdf`);
igual((await admin('select documento from cli_arquivos where caminho = $1', [`${S7}/k.pdf`]))[0].documento, 'Alvará de funcionamento', 'arquivo vai para o documento incluído');
igual((await rpc(ANA, 'incluir_documento', S7, 'Balanço')).ok, false, 'vendedor não inclui documento depois de aberta');
await admin(`update cli_solicitacoes set criada_em = now() - interval '2 hours' where id = $1`, [S7]);
igual((await arq(ANA, S7, 'Cartão CNPJ', 'c.pdf', `${S7}/l.pdf`)).ok, false, 'vendedor não anexa mais de 1 hora depois de abrir');
igual((await rpc(CARLA, 'incluir_documento', S7, 'Procuração')).ok, true, 'cadastro inclui documento');
ok(/já tem arquivo/.test((await rpc(CARLA, 'remover_documento', S7, 'Alvará de funcionamento')).erro), 'não tira documento com arquivo');
ok(/Só um documento incluído/.test((await rpc(CARLA, 'remover_documento', S7, 'Cartão CNPJ')).erro), 'não tira documento da lista exigida');
igual((await rpc(CARLA, 'remover_documento', S7, 'Procuração')).ok, true, 'cadastro tira documento incluído sem arquivo');
const pedir3 = (uid, id, texto, novos) => como(uid, 'select public.cli_pedir_documentos($1, $2, $3::text[])', [id, texto, novos]);
igual((await pedir3(ANA, S7, '', ['Balanço'])).ok, false, 'vendedor não devolve');
igual((await pedir3(CARLA, S7, '', ['Balanço 2025', 'Certidão negativa'])).ok, true, 'cadastro devolve com documentos novos');
s = await sol(ANA, S7);
igual(s.etapa, 'aguardando_documentos', 'devolvida aguarda documentos');
igual(s.pendencia, 'Enviar: Balanço 2025, Certidão negativa', 'pendência lista os documentos novos');
igual(await estadoDoc(S7, 'Balanço 2025'), undefined, 'documento novo fica como falta');
igual((await arq(ANA, S7, 'Balanço 2025', 'balanco.pdf', `${S7}/m.pdf`)).ok, true, 'vendedor anexa o documento novo');
igual(await estadoDoc(S7, 'Balanço 2025'), 'recebido', 'documento novo fica como enviado');
igual((await rpc(ANA, 'comentar', S7, 'Certidão sai amanhã.')).ok, false, 'vendedora não comenta, só responde (0078)');
igual((await rpc(ANA, 'responder_pendencia', S7, 'Anexei o balanço.')).ok, true, 'vendedor responde');
igual((await pedir3(CARLA, S7, 'Balanço sem assinatura.', [])).ok, true, 'pedir só com texto continua valendo');
igual((await sol(CARLA, S7)).pendencia, 'Balanço sem assinatura.', 'pendência só com o texto');

// --- dados para o SIG e baixa automática (0059)
const pSig = { ...base, doc: '26222465000180', fundacao: '2016-09-22', inscricao_estadual: '87.225.57-7', email_nfe: 'NFE@cliente.com', cep: '20961-100', logradouro: 'Rua do Engenho Novo', endereco_numero: '479', complemento: 'Loja B', bairro: 'Sampaio', uf: 'rj', whatsapp: '21 99325-8419', cnae: 'Lojas de variedades', situacao_receita: 'ativa' };
ok(/CEP/.test((await criar(ANA, { ...pSig, cep: '123' })).erro), 'CEP inválido barra');
ok(/fundação/.test((await criar(ANA, { ...pSig, fundacao: '2999-01-01' })).erro), 'fundação no futuro barra');
ok(/NF-e/.test((await criar(ANA, { ...pSig, email_nfe: 'x' })).erro), 'e-mail da NF-e inválido barra');
const r8 = await criar(ANA, pSig);
igual(r8.ok, true, 'cria com os dados do SIG');
const S8 = r8.linhas[0].id;
s = await sol(ANA, S8);
igual(s.cep, '20961100', 'CEP só com números');
igual(s.uf, 'RJ', 'UF em maiúscula');
igual(s.logradouro, 'RUA DO ENGENHO NOVO', 'endereço em maiúscula, como no SIG');
igual(s.email_nfe, 'nfe@cliente.com', 'e-mail da NF-e em minúscula');
igual(String(s.fundacao).slice(0, 4) === '2016' || (s.fundacao instanceof Date && s.fundacao.getFullYear() === 2016), true, 'data de fundação gravada');
igual(s.situacao_receita, 'ATIVA', 'situação na Receita');
igual((await como(ANA, `select public._cli_marcar_cadastrado_auto($1, '31077')`, [S8])).ok, false, 'navegador não chama a baixa automática');
igual((await admin(`select public._cli_marcar_cadastrado_auto($1, '31077') r`, [S8]))[0].r, false, 'baixa automática só depois de aprovada');
await rpc(CARLA, 'aprovar', S8, 2000, '28 dias', '', 'DEP', '028', 242, FICHA);
await admin('delete from cli_avisos');
igual((await admin(`select public._cli_marcar_cadastrado_auto($1, '31077') r`, [S8]))[0].r, true, 'servidor marca cadastrada no SIG');
s = await sol(ANA, S8);
igual(s.etapa, 'cadastrada_sig', 'baixa automática muda a etapa');
igual(s.codigo_sig, '31077', 'baixa automática grava o código');
igual(s.cadastro_automatico, true, 'baixa marcada como automática');
igual((await admin(`select autor_nome from cli_historico where solicitacao_id = $1 order by id desc limit 1`, [S8]))[0].autor_nome, 'Sistema (SIG2000)', 'histórico em nome do sistema');
igual((await admin('select destinatarios from cli_avisos'))[0]?.destinatarios.join(), 'ana@vend.com', 'vendedor avisado da baixa automática');
igual((await admin(`select public._cli_marcar_cadastrado_auto($1, '1') r`, [S8]))[0].r, false, 'não marca duas vezes');

// --- bloqueio na hora
await admin(`update perfis set ativo = false where id = $1`, [ANA]);
igual(await conta(ANA, 'cli_solicitacoes'), 0, 'usuário desativado perde a leitura na hora');
igual((await rpc(ANA, 'comentar', S1, 'x')).ok, false, 'usuário desativado perde as ações na hora');

// --- configuração
igual((await como(CARLA, `update cli_config set valor = '3' where chave = 'dias_alerta_parada'`)).ok, true, 'cadastro altera a configuração');
igual((await admin(`select valor from cli_config where chave = 'dias_alerta_parada'`))[0].valor, '3', 'configuração gravada');
await como(BIA, `update cli_config set valor = '9' where chave = 'dias_alerta_parada'`);
igual((await admin(`select valor from cli_config where chave = 'dias_alerta_parada'`))[0].valor, '3', 'vendedor não altera a configuração');
igual((await como(CARLA, `insert into cli_documentos_exigidos (tipo, nome, ordem) values ('PJ', 'Balanço', 8)`)).ok, true, 'cadastro mantém a lista de documentos');
igual((await como(BIA, `insert into cli_documentos_exigidos (tipo, nome, ordem) values ('PJ', 'Outro', 9)`)).ok, false, 'vendedor não mexe na lista de documentos');

// --- adaptação ao portal (perfis.papel_clientes)
igual(await conta(FORA, 'cli_solicitacoes'), 0, 'usuário do portal sem acesso ao módulo não vê nada');
igual((await criar(FORA, { ...base, doc: '45723174000110' })).ok, false, 'usuário sem acesso ao módulo não cria');
igual((await como(FORA, 'select count(*)::int n from public.cli_pessoas()')).linhas[0].n, 0, 'sem acesso não lista as pessoas');
const pessoas = (await como(CARLA, 'select * from public.cli_pessoas()')).linhas;
igual(pessoas.length, 3, 'lista de pessoas traz só os ativos com acesso (a Ana foi desativada acima)');
igual(pessoas.find((p) => p.id === BIA)?.perfil, 'vendedor', 'operador aparece como vendedor');
igual(pessoas.find((p) => p.id === DIR)?.perfil, 'consulta', 'leitor aparece como consulta');
igual((await admin('select enviado_por_nome from cli_arquivos order by enviado_em limit 1'))[0].enviado_por_nome, 'Ana Vendedora', 'arquivo guarda o nome de quem enviou');
igual((await criar(CARLA, { ...base, doc: '45723174000110', vendedor_id: DIR })).ok, false, 'cadastro não abre em nome de quem não é vendedor');
await admin(`update perfis set papel_clientes = 'leitor' where id = $1`, [BIA]);
igual((await criar(BIA, { ...base, doc: '45723174000110' })).ok, false, 'trocar o papel vale na hora');
await admin(`update perfis set papel_clientes = 'operador' where id = $1`, [BIA]);
const r5 = await criar(BIA, { ...base, doc: '45723174000110' });
const S5 = r5.linhas[0].id;
await como(BIA, `insert into storage.objects (bucket_id, name, owner_id) values ('clientes-documentos', $1, $2)`, [`${S5}/orfao.pdf`, BIA]);
await como(BIA, `insert into storage.objects (bucket_id, name, owner_id) values ('clientes-documentos', $1, $2)`, [`${S5}/registrado.pdf`, BIA]);
await arq(BIA, S5, 'Cartão CNPJ', 'cartao.pdf', `${S5}/registrado.pdf`);
await como(CARLA, `delete from storage.objects where name = $1`, [`${S5}/orfao.pdf`]);
igual((await admin('select count(*)::int n from storage.objects where name = $1', [`${S5}/orfao.pdf`]))[0].n, 1, 'outro usuário não apaga o arquivo');
await como(BIA, `delete from storage.objects where name like $1`, [`${S5}/%`]);
igual((await admin('select count(*)::int n from storage.objects where name = $1', [`${S5}/orfao.pdf`]))[0].n, 0, 'quem enviou apaga o arquivo não registrado');
igual((await admin('select count(*)::int n from storage.objects where name = $1', [`${S5}/registrado.pdf`]))[0].n, 1, 'arquivo registrado não pode ser apagado');

// --- Arquivo e regra de guarda (0062): compila em 180 dias (0065; era 90); a mais nova do mesmo CNPJ/CPF substitui a anterior
const ADM = '00000000-0000-4000-8000-000000000001';
await db.exec(`insert into auth.users values ('${ADM}', 'adm@jae.com'); insert into perfis (id, nome, papel_clientes, ativo, administrador) values ('${ADM}', 'Admin Portal', null, true, true)`);
const nova = async (etapa, campo, dias, doc = '11222333000181') => (await admin(`insert into cli_solicitacoes (vendedor_id, tipo, doc, razao, cidade, limite_solicitado, etapa, ${campo})
  values ('${BIA}', 'PJ', $1, 'Antiga Ltda', 'Rio', 0, '${etapa}', now() - interval '${dias} days') returning id`, [doc]))[0].id;
const VELHA = await nova('cadastrada_sig', 'cadastrada_em', 200, '33000167000101');  // passou de 180 dias: compila
const NOVA90 = await nova('recusada', 'decidida_em', 120, '33000167000102');        // 120 dias: com a regra antiga compilava, agora não
const ANT = await nova('cadastrada_sig', 'cadastrada_em', 40, '33000167000103');     // substituída pela ATU
const ATU = await nova('cadastrada_sig', 'cadastrada_em', 2, '33000167000103');      // atualização de cadastro
const CAD1 = await nova('cadastrada_sig', 'cadastrada_em', 40, '33000167000104');    // cadastrada...
const REC2 = await nova('recusada', 'decidida_em', 3, '33000167000104');             // ...recusa depois não substitui
for (const [id, nome] of [[VELHA, 'v.pdf'], [ANT, 'a.pdf']]) {
  await admin(`insert into cli_arquivos (solicitacao_id, documento, nome, caminho, tamanho, enviado_por) values ($1, 'Cartão CNPJ', $2, $3, 2048, '${BIA}')`, [id, nome, `${id}/${nome}`]);
  await admin(`insert into storage.objects (bucket_id, name, owner_id) values ('clientes-documentos', $1, '${BIA}')`, [`${id}/${nome}`]);
}
await admin(`insert into cli_historico (solicitacao_id, autor_id, autor_nome, perfil, evento, detalhe) values ($1, '${CARLA}', 'Carla Cadastro', 'cadastro', 'Aprovada', 'Limite R$ 1.000,00')`, [VELHA]);
await admin(`insert into cli_solicitacao_documentos values ($1, 'Cartão CNPJ', 'ok')`, [VELHA]);
await admin(`insert into cli_pareceres (solicitacao_id, texto, autor_id) values ($1, 'parecer antigo', '${CARLA}'), ($2, 'parecer em andamento', '${CARLA}')`, [VELHA, S5]);
igual((await como(CARLA, 'select count(*)::int n from public.cli_arquivo()')).ok, true, 'cadastro abre o Arquivo');
igual((await como(ADM, 'select count(*)::int n from public.cli_arquivo()')).ok, true, 'administrador do portal abre o Arquivo');
ok(/só do setor de cadastro/.test((await como(DIR, 'select * from public.cli_arquivo()')).erro), 'consulta não abre o Arquivo');
igual((await como(BIA, 'select * from public.cli_arquivo()')).ok, false, 'vendedor não abre o Arquivo');
igual((await como(FORA, 'select * from public.cli_arquivo()')).ok, false, 'usuário sem acesso não abre o Arquivo');
const linhaArq = async (id) => (await como(CARLA, 'select * from public.cli_arquivo() where id = $1', [id])).linhas[0];
const lv = await linhaArq(VELHA);
igual(lv.qtd_arquivos, 1, 'Arquivo conta os arquivos guardados');
igual(Math.round((new Date(lv.compilar_em) - new Date(lv.concluida_em)) / 864e5), 180, 'compila 180 dias depois da conclusão');
igual((await linhaArq(S5)).compilar_em, null, 'em andamento não tem prazo');
igual((await linhaArq(ANT)).substituida_por, (await admin('select numero from cli_solicitacoes where id = $1', [ATU]))[0].numero, 'atualização substitui a anterior');
igual((await linhaArq(CAD1)).substituida_por, null, 'recusa depois não substitui a cadastrada');
igual(await conta(ADM, 'cli_solicitacoes') > 0, true, 'administrador sem papel no módulo lê as solicitações');
igual(await conta(DIR, 'cli_pareceres'), 1, 'consulta lê só o parecer em andamento');
igual(await conta(CARLA, 'cli_pareceres') >= 2, true, 'cadastro lê o parecer de concluída');
igual(await conta(ADM, 'cli_pareceres') >= 2, true, 'administrador lê o parecer de concluída');
const verObj = async (uid, nome) => (await como(uid, 'select count(*)::int n from storage.objects where name = $1', [nome])).linhas[0].n;
igual(await verObj(DIR, `${VELHA}/v.pdf`), 0, 'consulta não abre documento de concluída');
igual(await verObj(DIR, `${S5}/registrado.pdf`), 1, 'consulta abre documento em andamento');
igual(await verObj(CARLA, `${VELHA}/v.pdf`), 1, 'cadastro abre documento de concluída');
igual(await verObj(ADM, `${VELHA}/v.pdf`), 1, 'administrador abre documento de concluída');
igual(await verObj(BIA, `${VELHA}/v.pdf`), 0, 'vendedor não abre documento registrado');
igual((await como(CARLA, 'select * from public._cli_descarte_vencido()')).ok, false, 'navegador não chama a rotina');
igual((await como(CARLA, 'select public._cli_compilar($1, $2)', [VELHA, ['x']])).ok, false, 'navegador não compila');
const venc = await admin('select * from public._cli_descarte_vencido()');
const tem = (o, id) => venc.some((v) => v.o_que === o && v.solicitacao_id === id);
ok(tem('compilar', VELHA) && tem('substituida', ANT), 'rotina acha o que venceu e o que foi substituído');
ok(![NOVA90, ATU, CAD1, REC2, S5].some((id) => venc.some((v) => v.solicitacao_id === id)), 'rotina não pega o que não venceu');
igual(venc.find((v) => v.solicitacao_id === VELHA).caminhos.join(), `${VELHA}/v.pdf`, 'rotina recebe os caminhos para o Storage');
ok(/data de compilar/.test(await admin('select public._cli_compilar($1, $2)', [NOVA90, []]).then(() => '', (e) => e.message)), 'não compila antes dos 180 dias');
igual((await admin('select public._cli_compilar($1, $2) n', [VELHA, ['outro/caminho.pdf']]))[0].n, 0, 'só tira registro do arquivo que saiu do Storage');
igual((await admin('select compilada_em from cli_solicitacoes where id = $1', [VELHA]))[0].compilada_em, null, 'com arquivo sobrando não compila');
igual((await admin('select public._cli_compilar($1, $2) n', [VELHA, [`${VELHA}/v.pdf`]]))[0].n, 1, 'tira o registro do arquivo apagado');
const cv = (await admin('select * from cli_solicitacoes where id = $1', [VELHA]))[0];
ok(cv.compilada_em && /Documentos recebidos: Cartão CNPJ/.test(cv.resumo) && /Carla Cadastro · Aprovada: Limite R\$ 1.000,00/.test(cv.resumo), 'resumo com documentos e linha do tempo');
igual((await admin('select (select count(*) from cli_historico where solicitacao_id = $1) + (select count(*) from cli_solicitacao_documentos where solicitacao_id = $1) n', [VELHA]))[0].n.toString(), '0', 'detalhes apagados depois do resumo');
igual(await conta(CARLA, 'cli_pareceres') >= 2, true, 'parecer fica depois de compilar');
igual((await admin('select public._cli_apagar_substituida($1, $2) r', [ANT, []]))[0].r, false, 'substituída com arquivo no Storage não é apagada');
igual((await admin('select public._cli_apagar_substituida($1, $2) r', [ANT, [`${ANT}/a.pdf`]]))[0].r, true, 'substituída é apagada');
igual((await admin('select count(*)::int n from cli_solicitacoes where id = $1', [ANT]))[0].n, 0, 'anterior some inteira');
igual((await admin('select public._cli_apagar_substituida($1, $2) r', [CAD1, []]))[0].r, false, 'não apaga o que não foi substituído');
const desc = await admin('select * from cli_descartes order by id');
igual(desc.map((d) => d.o_que).join(), 'compilada,substituida', 'rotina anotada');
ok(!Object.keys(desc[0]).some((k) => /doc|razao|cnpj|cpf/.test(k)), 'registro da rotina sem dado pessoal');
igual(Number(desc[0].bytes), 2048, 'registro anota o tamanho');
igual(await conta(CARLA, 'cli_descartes'), 2, 'cadastro vê o registro da rotina');
igual(await conta(DIR, 'cli_descartes'), 0, 'consulta não vê o registro da rotina');
await admin(`insert into storage.objects (bucket_id, name, owner_id, created_at) values ('clientes-documentos', $1, '${BIA}', now() - interval '3 days'), ('clientes-documentos', $2, '${BIA}', now())`, [`${S5}/velho.pdf`, `${S5}/novo.pdf`]);
const orf = (await admin('select * from public._cli_orfaos()')).map((o) => o.caminho);
ok(orf.includes(`${S5}/velho.pdf`) && !orf.includes(`${S5}/novo.pdf`) && !orf.includes(`${S5}/registrado.pdf`), 'órfão só depois de 2 dias e nunca o registrado');

// --- Notificações no sino (0063)
const cnpj = (b) => { const d = (n) => { const p = n.length === 12 ? [5,4,3,2,9,8,7,6,5,4,3,2] : [6,5,4,3,2,9,8,7,6,5,4,3,2]; const r = [...n].reduce((t, c, i) => t + +c * p[i], 0) % 11; return r < 2 ? 0 : 11 - r; }; const x = b + d(b); return x + d(x); };
await db.exec(`delete from ag_notificacoes`);
const sino = async (uid) => (await como(uid, `select tipo, titulo, texto, link from ag_notificacoes where sistema = 'clientes' order by id`)).linhas;
const rN = await criar(BIA, { ...base, doc: cnpj('776543210001') });
igual(rN.ok, true, 'vendedora abre para testar o sino');
const SN = rN.linhas[0].id;
igual((await sino(CARLA)).map((n) => n.tipo).join(), 'nova', 'cadastro recebe solicitação nova');
igual((await sino(BIA)).length, 0, 'quem abriu não é avisado');
igual((await sino(DIR)).length, 0, 'consulta não recebe');
ok((await sino(CARLA))[0].link === `/clientes/${SN}` && /CAD-\d{4}/.test((await sino(CARLA))[0].titulo), 'aviso leva à solicitação');
await rpc(CARLA, 'iniciar_analise', SN);
igual((await sino(BIA)).map((n) => n.titulo.split(' · ')[0]).join(), 'Em análise', 'vendedora recebe o andamento');
await como(CARLA, 'select public.cli_pedir_documentos($1, $2)', [SN, 'Falta o contrato.']);
await rpc(BIA, 'responder_pendencia', SN, 'Anexei.');
igual((await sino(CARLA)).map((n) => n.tipo).join(), 'nova,resposta', 'cadastro recebe a resposta');
await rpc(CARLA, 'aprovar', SN, 7500, '28 dias', 'ok', 'BLT', '021', 242, FICHA);
await rpc(CARLA, 'marcar_cadastrado', SN, '45678');
const sb = await sino(BIA);
igual(sb.map((n) => n.tipo).join(), 'andamento,pendencia,aprovado,liberado', 'vendedora recebe andamento e aviso final');
ok(/R\$ 7\.500,00/.test(sb[2].texto) && /28 dias/.test(sb[2].texto), 'aviso de aprovado traz limite e condição');
ok(/45678/.test(sb[3].texto), 'aviso de liberado traz o código do SIG');
ok(!(await sino(CARLA)).some((n) => ['aprovado', 'liberado', 'andamento'].includes(n.tipo)), 'cadastro não é avisado da própria ação');
const rR = await criar(BIA, { ...base, doc: cnpj('776543220001') });
await rpc(CARLA, 'recusar', rR.linhas[0].id, 'Restrição no Serasa.');
ok((await sino(BIA)).some((n) => n.tipo === 'recusado' && /Serasa/.test(n.texto)), 'vendedora recebe a recusa com o motivo');
igual((await como(BIA, 'select count(*)::int n from ag_notificacoes')).linhas[0].n, (await sino(BIA)).length, 'cada um lê só as próprias');
await admin(`insert into ag_notificacoes (usuario_id, sistema, tipo, titulo, criado_em) values ('${BIA}', 'clientes', 'x', 'velha', now() - interval '200 days')`);
await admin(`insert into cli_avisos (destinatarios, assunto, linhas, enviado_em) values ('{a@b.c}', 'x', '{x}', now() - interval '200 days'), ('{a@b.c}', 'y', '{y}', now() - interval '120 days')`);
igual((await admin('select public._cli_limpar_avisos() n'))[0].n, 2, 'limpa aviso de e-mail e do sino com mais de 180 dias (o de 120 fica)');

// --- Excluir solicitação (0064): só o perfil Cadastro, com o código digitado
const rX = await criar(BIA, { ...base, doc: cnpj('776543230001') });
const SX = rX.linhas[0].id;
await arq(BIA, SX, 'Cartão CNPJ', 'x.pdf', `${SX}/x.pdf`);
const codX = (await admin('select public.cli_codigo(numero) c from cli_solicitacoes where id = $1', [SX]))[0].c;
igual((await como(BIA, 'select public.cli_excluir($1, $2)', [SX, codX])).ok, false, 'vendedora não exclui');
igual((await como(DIR, 'select public.cli_excluir($1, $2)', [SX, codX])).ok, false, 'consulta não exclui');
igual((await como(ADM, 'select public.cli_excluir($1, $2)', [SX, codX])).ok, false, 'administrador sem perfil Cadastro não exclui');
ok(/para confirmar/.test((await como(CARLA, 'select public.cli_excluir($1, $2)', [SX, 'CAD-9999'])).erro), 'exclusão pede o código certo');
ok((await sino(CARLA)).some((n) => n.link === `/clientes/${SX}`), 'havia aviso no sino da solicitação');
const ex = await como(CARLA, 'select public.cli_excluir($1, $2) c', [SX, codX.toLowerCase()]);
igual(ex.ok, true, 'cadastro exclui');
igual(ex.linhas?.[0].c.join(), `${SX}/x.pdf`, 'devolve os arquivos para apagar no Storage');
igual((await admin('select count(*)::int n from cli_solicitacoes where id = $1', [SX]))[0].n, 0, 'solicitação some');
igual((await admin('select count(*)::int n from cli_arquivos where solicitacao_id = $1', [SX]))[0].n, 0, 'arquivos registrados somem');
ok(!(await sino(CARLA)).some((n) => n.link === `/clientes/${SX}`), 'aviso do sino some junto');
const dx = (await admin(`select * from cli_descartes where o_que = 'excluida'`))[0];
ok(dx && dx.por_nome === 'Carla Cadastro' && dx.qtd_arquivos === 1, 'exclusão anotada com quem excluiu');
igual(await criar(BIA, { ...base, doc: cnpj('776543230001') }).then((r) => r.ok), true, 'CNPJ fica livre para nova solicitação');

// --- Campos e documentos obrigatórios (0068)
igual((await admin("select valor from cli_config where chave = 'campos_obrigatorios'"))[0]?.valor, 'logradouro,endereco_numero,bairro,uf,inscricao_estadual', 'padrão: o que o formulário já exigia, mais a inscrição estadual (0078)');
igual((await admin('select count(*)::int n from cli_documentos_exigidos where obrigatorio'))[0].n, 0, 'nenhum documento começa obrigatório');
igual((await como(CARLA, "update cli_config set valor = 'cep' where chave = 'campos_obrigatorios' returning chave")).linhas.length, 1, 'cadastro altera os campos obrigatórios');
igual((await como(BIA, "update cli_config set valor = '' where chave = 'campos_obrigatorios' returning chave")).linhas?.length ?? 0, 0, 'vendedor não altera os campos obrigatórios');
igual((await como(CARLA, 'update cli_documentos_exigidos set obrigatorio = true where id = (select min(id) from cli_documentos_exigidos) returning id')).linhas.length, 1, 'cadastro marca documento obrigatório');

// --- Agente de crédito (0069)
const AGT = '00000000-0000-4000-8000-0000000000a9';
await db.exec(`insert into auth.users values ('${AGT}', 'agente@jae.com'); insert into perfis (id, nome, papel_clientes, ativo) values ('${AGT}', 'Agente de crédito', 'admin', true)`);
igual((await como(CARLA, 'select count(*)::int n from cli_credito_regras')).linhas?.[0].n, 13, 'regras iniciais carregadas e lidas pelo cadastro');
igual((await como(DIR, 'select count(*)::int n from cli_credito_regras')).linhas?.[0].n, 13, 'consulta lê as regras');
igual((await como(BIA, 'select count(*)::int n from cli_credito_regras')).linhas?.[0].n, 0, 'vendedor não lê as regras');
const regra = (uid, p) => como(uid, 'select public.cli_salvar_regra($1::jsonb) id', [JSON.stringify(p)]);
igual((await regra(BIA, { nome: 'Teste', fator: 'serasa.score', operador: '<', valor: '100', efeito: 'recusar' })).ok, false, 'vendedor não cria regra');
const rg = await regra(CARLA, { nome: 'Score muito baixo', fator: 'serasa.score', operador: '<', valor: '200', efeito: 'recusar' });
igual(rg.ok, true, 'cadastro cria regra');
const RG = rg.linhas?.[0].id;
igual((await regra(CARLA, { id: RG, ativo: false })).ok, true, 'cadastro desliga a regra');
const rgL = (await admin('select * from cli_credito_regras where id = $1', [RG]))[0];
ok(rgL.ativo === false && rgL.nome === 'Score muito baixo' && rgL.valor === '200', 'alteração parcial mantém os outros campos');
ok(/Regra incompleta/.test((await regra(CARLA, { nome: 'Sem teto', fator: 'receita.idade_meses', operador: '<', valor: '3', efeito: 'limite_maximo' })).erro), 'teto de limite exige o valor');
ok(/Regra incompleta/.test((await regra(CARLA, { nome: 'Fator ruim', fator: 'Score', operador: '<', valor: '3', efeito: 'recusar' })).erro), 'fator fora do formato barra');

const rA = await criar(BIA, { ...base, doc: cnpj('451230980001'), limite_solicitado: 2500 });
const SA = rA.linhas[0].id;
const analise = async (id) => (await admin(`insert into cli_credito_analises (solicitacao_id, origem, situacao, recomendacao, limite_sugerido, confianca, parecer)
  values ($1, 'automatica', 'concluida', 'aprovar', 2000, 0.9, 'Parecer de teste') returning id`, [id]))[0].id;
const AN = await analise(SA);
igual((await como(BIA, 'select count(*)::int n from cli_credito_analises')).linhas?.[0].n, 0, 'vendedor não lê a análise do agente');
igual((await como(CARLA, 'select count(*)::int n from cli_credito_analises')).linhas?.[0].n, 1, 'cadastro lê a análise');
igual((await como(DIR, 'select count(*)::int n from cli_credito_analises')).linhas?.[0].n, 1, 'consulta lê a análise');
igual((await como(CARLA, `insert into cli_credito_analises (solicitacao_id, origem) values ($1, 'manual')`, [SA])).ok, false, 'navegador não grava análise');
const FICHA_AG = JSON.stringify({ atividade: 'Comercio varejista', tipo_contribuinte: 'Todos/CONTRB', cst: '0 - Contribuinte do Imposto', grupo_clientes: '2' });
const aprovarAg = (lim, modo = 'BLT', prazo = '029', ven = 242, id = SA, an = AN, ficha = FICHA_AG) =>
  como(null, 'select 1').then(() => db.query('select public._cli_agente_aprovar($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb) r', [id, an, lim, '28 dias', 'Parecer do agente', modo, prazo, ven, ficha])
    .then((r) => ({ ok: true, r: r.rows[0].r })).catch((e) => ({ ok: false, erro: e.message })));
igual((await como(CARLA, 'select public._cli_agente_aprovar($1, $2, 1, $3, $4, $5, $6, 1, $7::jsonb)', [SA, AN, '', '', 'BLT', '029', FICHA_AG])).ok, false, 'navegador não chama a aprovação do agente');
ok(/sem usuário/.test((await aprovarAg(2000)).erro), 'sem usuário configurado o agente não aprova');
await admin(`update cli_config set valor = $1 where chave = 'agente_usuario_id'`, [AGT]);
ok(/modo automático/.test((await aprovarAg(2000)).erro), 'no modo sugestão o agente não aprova');
await admin(`update cli_config set valor = 'automatico' where chave = 'agente_modo'`);
ok(/alçada/.test((await aprovarAg(2000)).erro), 'alçada 0 = nunca aprova sozinho');
await admin(`update cli_config set valor = '3000' where chave = 'agente_alcada'`);
ok(/alçada/.test((await aprovarAg(3500)).erro), 'acima da alçada barra');
ok(/Ficha do SIG/.test((await aprovarAg(2000, 'BLT', '')).erro), 'sem prazo do SIG barra');
ok(/Ficha do SIG/.test((await aprovarAg(2000, 'BLT', '029', 242, SA, AN, '{}')).erro), 'sem atividade barra');
await admin(`update perfis set papel_clientes = 'operador' where id = $1`, [AGT]);
ok(/sem usuário/.test((await aprovarAg(2000)).erro), 'usuário do agente precisa ser do perfil Cadastro');
await admin(`update perfis set papel_clientes = 'admin' where id = $1`, [AGT]);
const ap = await aprovarAg(2000);
igual(ap.r, true, 'agente aprova dentro da alçada');
const sA = (await admin('select * from cli_solicitacoes where id = $1', [SA]))[0];
ok(sA.etapa === 'aprovada' && Number(sA.limite_aprovado) === 2000 && sA.decidida_por === AGT && sA.sig_prazo_pagamento === '029' && sA.sig_vendedor === 242 && sA.sig_ficha.atividade === 'COMERCIO VAREJISTA' && sA.sig_ficha.grupo_clientes === '2', 'aprovação grava limite, quem decidiu e a Ficha do SIG');
igual((await admin('select texto from cli_pareceres where solicitacao_id = $1', [SA]))[0]?.texto, 'Parecer do agente', 'parecer do agente fica no parecer interno');
igual((await admin('select aprovada_automaticamente a from cli_credito_analises where id = $1', [AN]))[0].a, true, 'análise marcada como aprovada automaticamente');
ok((await admin(`select autor_nome, detalhe from cli_historico where solicitacao_id = $1 and evento = 'Aprovada'`, [SA]))[0]?.detalhe.startsWith('Aprovada automaticamente'), 'histórico mostra a aprovação automática');
ok((await sino(BIA)).some((n) => n.tipo === 'aprovado' && n.link === `/clientes/${SA}`), 'vendedora recebe o aviso de aprovado');
igual((await aprovarAg(2000)).r, false, 'não aprova de novo solicitação que já saiu de Recebida');
const rB = await criar(BIA, { ...base, doc: cnpj('451230980002'.slice(0, 12)), limite_solicitado: 1000 });
const SB = rB.linhas?.[0]?.id;
if (SB) {
  await como(CARLA, 'select public.cli_iniciar_analise($1)', [SB]);
  igual((await aprovarAg(1000, 'BLT', '029', 242, SB, await analise(SB))).r, false, 'solicitação que uma pessoa já pegou fica com ela');
}
igual((await db.query('select public._cli_agente_registrar($1, $2) r', [SA, 'Análise concluída'])).rows[0].r, true, 'agente registra no histórico');

// --- Fluxo do Fiscal, ficha nova e edição (0077/0078)
await admin("update cli_config set valor = 'sim' where chave = 'etapa_fiscal'");
const FISC = '00000000-0000-4000-8000-0000000000f1';
await db.exec(`insert into auth.users values ('${FISC}', 'fiscal@jae.com'); insert into perfis (id, nome, papel_fiscal, ativo) values ('${FISC}', 'Fiscal Fê', 'operador', true)`);
await db.exec('delete from ag_notificacoes');
const fic = { ...base, doc: cnpj('881122330001'), inscricao_estadual: '' };
ok(/inscrição estadual/.test((await criar(BIA, fic)).erro), 'empresa sem inscrição estadual barra');
ok(/duas referências/.test((await criar(BIA, { ...fic, inscricao_estadual: 'ISENTO', referencias: [{ empresa: 'Só uma', telefone: '2122223333' }] })).erro), 'empresa com uma referência só barra');
ok(/empresa e o telefone/.test((await criar(BIA, { ...fic, inscricao_estadual: 'ISENTO', referencias: [{ empresa: 'A', telefone: '' }, { empresa: 'B', telefone: '2122223333' }] })).erro), 'referência sem telefone barra');
ok(/Tipo de telefone/.test((await criar(BIA, { ...fic, inscricao_estadual: 'ISENTO', telefones: [{ numero: '21 99999-0000', tipo: 'Fax' }] })).erro), 'etiqueta de telefone fora do SIG barra');
ok(/entrega/.test((await criar(BIA, { ...fic, inscricao_estadual: 'ISENTO', entrega: { cep: '20961100', logradouro: 'Rua A' } })).erro), 'endereço de entrega incompleto barra');
const tels = [{ numero: '21 2555-1000', tipo: 'Comercial' }, { numero: '21 99325-8419', tipo: 'WhatsApp' }, { numero: '21 3333-0000', tipo: 'Assistente' }];
const ent = { cep: '20961-100', logradouro: 'Rua do Engenho Novo', numero: '480', complemento: 'fundos', bairro: 'Sampaio', cidade: 'Rio de Janeiro', uf: 'rj' };
const rF = await criar(BIA, { ...fic, inscricao_estadual: '87.225.57-7', telefones: tels, entrega: ent, modo_solicitado: 'blt', prazo_solicitado: '024', motivo: 'atualizacao', codigo_sig_anterior: '24607', vendedor_sig_anterior: '242 - REGIANEK', dados_receita: true });
igual(rF.ok, true, 'cria com telefones, entrega, forma e prazo');
const SF = rF.linhas?.[0]?.id;
let sf = await sol(BIA, SF);
igual(sf.etapa, 'fiscal', 'solicitação nasce no Fiscal');
ok(sf.telefone === '21 2555-1000' && sf.whatsapp === '21 99325-8419' && sf.telefones.length === 3, 'telefones gravados e colunas antigas preenchidas');
ok(sf.entrega?.cep === '20961100' && sf.entrega.uf === 'RJ' && sf.entrega.logradouro === 'RUA DO ENGENHO NOVO', 'endereço de entrega limpo');
ok(sf.referencias.length === 2 && sf.referencias[0].empresa === 'ATACADO UM', 'referências gravadas');
ok(sf.modo_solicitado === 'BLT' && sf.prazo_solicitado === '024', 'forma e prazo da vendedora');
ok(sf.motivo === 'atualizacao' && sf.codigo_sig_anterior === '24607' && sf.dados_receita === true, 'motivo e código do SIG anterior');
igual((await sino(CARLA)).length, 0, 'cadastro ainda não é avisado (está no Fiscal)');
const sinoF = async (uid) => (await como(uid, "select tipo, titulo, link from ag_notificacoes where sistema = 'fiscal' order by id")).linhas;
ok((await sinoF(FISC)).some((n) => n.link === '/fiscal/clientes/' + SF), 'Fiscal recebe no sino');
igual((await como(FISC, 'select count(*)::int n from cli_solicitacoes')).linhas?.[0].n ?? 0, 0, 'Fiscal não lê a tabela direto');
ok(((await como(FISC, 'select * from cli_fiscal_solicitacoes() x')).linhas ?? []).some((l) => l.x.id === SF && l.x.vendedor_nome === 'Bia Vendedora'), 'Fiscal lista as solicitações dele');
igual(((await como(CARLA, 'select * from cli_fiscal_solicitacoes()')).linhas ?? []).length, 0, 'cadastro não usa a lista do Fiscal');
igual((await rpc(CARLA, 'iniciar_analise', SF)).ok, false, 'cadastro não inicia antes do Fiscal');
igual((await como(CARLA, 'select public.cli_fiscal_liberar($1, $2, $3)', [SF, 'Jurídica', 'Todos/CONTRB'])).ok, false, 'cadastro não libera pelo Fiscal');
ok(/Pessoa/.test((await como(FISC, 'select public.cli_fiscal_liberar($1, $2, $3)', [SF, 'Empresa', 'Todos/CONTRB'])).erro), 'pessoa fora da lista barra');
ok(/contribuinte/.test((await como(FISC, 'select public.cli_fiscal_liberar($1, $2, $3)', [SF, 'Jurídica', 'x'])).erro), 'contribuinte fora da lista barra');
igual((await como(FISC, 'select public.cli_fiscal_liberar($1, $2, $3)', [SF, 'Jurídica não contribuinte', 'Não Contrib PJ S/A'])).ok, true, 'Fiscal libera');
sf = await sol(CARLA, SF);
ok(sf.etapa === 'recebida' && sf.fiscal_pessoa === 'Jurídica não contribuinte' && sf.fiscal_contribuinte === 'Não Contrib PJ S/A' && sf.fiscal_por === FISC, 'liberada vai para o cadastro com as respostas');
ok((await sino(CARLA)).some((n) => n.tipo === 'nova' && n.link === '/clientes/' + SF), 'cadastro recebe a solicitação nova ao liberar');
ok((await sino(BIA)).some((n) => /Liberada pelo Fiscal/.test(n.titulo)), 'vendedora vê que o Fiscal liberou');
ok((await admin("select perfil from cli_historico where solicitacao_id = $1 and evento = 'Liberada pelo Fiscal'", [SF]))[0]?.perfil === 'fiscal', 'histórico em nome do Fiscal');
ok(/já foi liberada/.test((await como(FISC, 'select public.cli_fiscal_liberar($1, $2, $3)', [SF, 'Jurídica', 'Todos/CONTRB'])).erro), 'não libera duas vezes');
// Edição da ficha pelo cadastro
const editar = (uid, p) => como(uid, 'select public.cli_editar_dados($1, $2::jsonb)', [SF, JSON.stringify(p)]);
igual((await editar(BIA, { razao: 'Outra Razão' })).ok, false, 'vendedora não edita');
igual((await editar(DIR, { razao: 'Outra Razão' })).ok, false, 'consulta não edita');
igual((await editar(CARLA, { razao: 'Mercado Novo Ltda', entrega: null, telefones: [{ numero: '21 2555-1000', tipo: 'Residencial' }] })).ok, true, 'cadastro edita');
sf = await sol(CARLA, SF);
ok(sf.razao === 'Mercado Novo Ltda' && sf.entrega === null && sf.telefones.length === 1 && sf.whatsapp === '' && sf.inscricao_estadual === '87.225.57-7', 'edição muda só o que veio');
ok(/razao/.test((await admin("select detalhe from cli_historico where solicitacao_id = $1 and evento = 'Ficha editada pelo cadastro'", [SF]))[0]?.detalhe), 'histórico lista os campos editados');
ok(/CEP/.test((await editar(CARLA, { cep: '1' })).erro), 'edição valida como a criação');
// Retornada e código do SIG no sino
await rpc(CARLA, 'iniciar_analise', SF);
await como(CARLA, 'select public.cli_pedir_documentos($1, $2)', [SF, 'Referências sem retorno.']);
ok((await sino(BIA)).some((n) => n.tipo === 'pendencia' && n.titulo.startsWith('Retornada:')), 'devolvida chega como Retornada');
await rpc(BIA, 'responder_pendencia', SF, 'Troquei as referências.');
await rpc(CARLA, 'aprovar', SF, 2000, '28 dias', '', 'BLT', '024', 242, FICHA);
await rpc(CARLA, 'marcar_cadastrado', SF, '39999');
ok((await sino(BIA)).some((n) => n.tipo === 'liberado' && /código SIG 39999/.test(n.titulo)), 'aviso de liberado traz o código no título');
// Pessoa física sem inscrição vira ISENTO; sem referências vale
const rPF = await criar(BIA, { tipo: 'PF', doc: '111.444.777-35', razao: 'Maria Souza', cidade: 'Niterói', limite_solicitado: 0 });
igual(rPF.ok, true, 'pessoa física sem inscrição e sem referência abre');
igual((await sol(BIA, rPF.linhas?.[0]?.id))?.inscricao_estadual, 'ISENTO', 'pessoa física sem inscrição vira ISENTO');
igual((await arq(BIA, rPF.linhas?.[0]?.id, 'RG e CPF', 'rg.pdf', `${rPF.linhas?.[0]?.id}/rg.pdf`)).ok, true, 'vendedora anexa enquanto está no Fiscal (1 hora)');
igual((await admin("select count(*)::int n from cli_documentos_exigidos where ativo and nome in ('Inscrição estadual (Sintegra)', 'Referências comerciais')"))[0].n, 0, 'saem os anexos de inscrição e referências');

console.log(`Testes: ${total - falhas.length} de ${total} passaram.` + (falhas.length ? '\nFALHAS:\n- ' + falhas.join('\n- ') : ''));
process.exit(falhas.length ? 1 : 0);
