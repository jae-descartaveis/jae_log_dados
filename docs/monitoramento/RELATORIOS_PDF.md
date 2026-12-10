# Relatórios em PDF

Este documento tem duas partes:

- **Parte A — PDFs que o sistema gera** (exportação do dashboard). Logo abaixo.
- **Parte B — PDFs que o sistema lê: romaneios do Fusion DMS** (qual NF esteve em qual rota). [Ir para a Parte B](#parte-b--romaneios-do-fusion-dms-nf-por-rota).

---

# Parte A — Exportação do dashboard em PDF

**Requisito:** exportar, a partir do dashboard, um PDF que mostre **somente o que o usuário escolheu ver**, ou seja, os filtros aplicados e os blocos selecionados.

Status: **versão 1 implementada (17/11/2026) para validação**, usando os padrões propostos nas decisões do §6. Modelos salvos, envio automático e o ícone "incluir no relatório" em cada bloco ficam para a fase 2.

---

## 1. Ideia central

O PDF é uma **fotografia do dashboard com recorte**:

```
Dashboard (filtros aplicados)
      │  botão "Gerar PDF"
      ▼
Painel "Montar relatório"  ── escolhe blocos, título e observação
      │
      ▼
Configuração do relatório (JSON: filtros + blocos + opções)
      │
      ▼
Página /relatorio  ── renderiza só os blocos escolhidos, com os MESMOS componentes do dashboard
      │
      ▼
Servidor gera o PDF (Chromium headless) ── A4, cabeçalho com logo, rodapé "Página X de Y"
      │
      ▼
Download  (+ registro em `relatorios_gerados`: quem, quando, configuração)
```

Por que assim:
- **Números idênticos** aos da tela: o PDF usa o mesmo código que calcula e desenha o dashboard. Não existe "segundo motor" de relatório que possa divergir.
- **Recorte explícito**: o usuário vê o que vai sair antes de gerar.
- **Reaproveitável**: a configuração é um JSON, então pode virar **modelo salvo** ("Relatório diário diretoria") e, no futuro, ser **enviada automaticamente** por e-mail todo dia.

---

## 2. Experiência do usuário

1. No dashboard, o usuário aplica os filtros normalmente (período, rota, ajudante...).
2. Clica em **Gerar PDF** (barra de filtros, ao lado de "Exportar CSV").
3. Abre o painel lateral **Montar relatório**:
   - **Filtros**: resumo dos filtros atuais, somente leitura ("13/11/2026 · Todas as rotas · Semáforo: VERMELHO"). Para mudar, fecha o painel e ajusta no dashboard.
   - **Blocos**: lista com caixas de seleção, agrupada por aba (§3). Vêm **pré-marcados os blocos da aba que está aberta**.
   - **Opções**: título (padrão: "Indicadores de Entregas — 13/11/2026"), observação livre (aparece no topo do PDF), orientação (paisagem/retrato), tabelas completas ou só as N primeiras linhas.
   - **Prévia**: miniatura da página ao lado, atualizada a cada mudança.
4. **Gerar** → download do PDF em poucos segundos.
5. (Fase 2) **Salvar como modelo** → aparece em "Meus relatórios" para gerar de novo com um clique, trocando só o período.

---

## 3. Catálogo de blocos

Cada bloco do dashboard vira um item selecionável. Proposta inicial:

| Aba | Blocos |
|---|---|
| Resumo | KPIs principais · Contagem por semáforo · Volume por período · Eficiência por período · Top rotas · Alertas |
| Por dia | Evolução diária · Tabela por dia |
| Rotas | KPIs de rotas · Top 15 por volume · Eficiência por rota · Tabela de rotas |
| Equipe | KPIs da equipe · Ranking por volume · Ranking por eficiência · Tabela de ajudantes |
| Devoluções | KPIs de devoluções · Motivos · Setor e tratativa · Tabela de devoluções |
| Registros | Tabela de operações · Avisos de qualidade do dado |

Na tela, cada bloco também ganha um ícone discreto ("incluir no relatório"). Assim dá para montar o PDF clicando direto nos blocos, sem abrir a lista.

---

## 4. Layout do PDF (conforme DESIGN.md §8)

- A4 **paisagem** por padrão; tabelas longas quebram página repetindo o cabeçalho.
- Cabeçalho: logo + título + período + filtros aplicados + "Gerado em 16/11/2026 14:32 por Igor".
- Linha de 2px `--jae-teal` separando o cabeçalho.
- Rodapé: "JAE Descartáveis — uso interno" · "Página X de Y".
- Blocos não são cortados no meio de uma página (`break-inside: avoid`), exceto tabelas.
- Gráficos renderizados em alta resolução (nada serrilhado).
- Sem cores de fundo de tela: fundo branco, para imprimir bem.

---

## 5. Implementação técnica

| Parte | Escolha | Motivo |
|---|---|---|
| Página do relatório | Rota `/relatorio` do próprio Next.js, recebendo a configuração | Reaproveita os componentes; o mesmo layout serve para a prévia |
| Geração do PDF | **Chromium headless** no servidor (`puppeteer-core` + `@sparticuz/chromium` na Vercel; Chrome/Edge local em desenvolvimento) | Resultado idêntico em qualquer computador; controla cabeçalho, rodapé e numeração de página; permite envio agendado no futuro |
| Segurança | O servidor abre `/relatorio` com um token temporário (60 s) do usuário logado; RLS continua valendo | O PDF nunca mostra dado que o usuário não poderia ver na tela |
| Histórico | Tabela `relatorios_gerados` (usuário, data, configuração; o PDF não é guardado) | Auditoria de quem exportou o quê, sem acumular arquivos com dados sensíveis |

**Alternativas descartadas:**
- *Imprimir pelo navegador (Ctrl+P → Salvar como PDF)*: rápido de fazer, mas o resultado muda de navegador para navegador, com margens e cabeçalhos que o usuário pode desconfigurar e sem numeração confiável.
- *Biblioteca que desenha o PDF do zero (react-pdf, jsPDF)*: exige redesenhar tudo uma segunda vez, inclusive os gráficos, e os números podem divergir da tela.

---

## 6. Decisões pendentes (com você)

1. **Pré-seleção**: abrir com os blocos da aba atual (proposta) ou com nenhum marcado?
2. **Modelos salvos**: entram já na primeira versão ou na fase 2?
3. **Tabelas longas** (ex.: 541 devoluções): completas por padrão ou limitadas às N primeiras (ex.: 50) com a opção "completa"?
4. **Identificação**: o PDF mostra "Gerado por <nome>"? Recomendado para auditoria.
5. **Envio automático** (ex.: PDF do dia anterior por e-mail às 8h): interessa? Muda pouco agora, mas define a fase 2.


---

# Parte B — Romaneios do Fusion DMS (NF por rota)

Status (18/11/2026): robô executável, tabela `pedidos` e importação **prontos**; 18/11 gravado (544 pedidos). Falta: carga desde 22/09 (rodar o robô) e o uso no ciclo das NFs (B8, passo 5). Item 64 da lista.

## B1. Objetivo

Saber **qual NF esteve em qual rota, em qual dia**. É só isso que importa nos romaneios: as demais informações do relatório do Fusion servem, no máximo, para conferência.

Com isso, o **pedido** deixa de ser só um número somado na rota (coluna PEDIDOS da planilha) e passa a existir **um por um, com seu código e sua NF**.

Uso **interno**, não aparece como bloco novo no dashboard:

1. **Re-entrega**: descobrir sozinho se uma NF que voltou foi re-entregue ou não (hoje toda reentrega não cancelada fica "em aberto" para sempre, por falta dessa informação).
2. **Ligação exata** devolução → operação pela NF (hoje é por placa + dia, com aproximação; regra 43).
3. **Conferência**: número de pedidos do romaneio × coluna PEDIDOS da planilha.

## B2. O que o Fusion entrega (fato, teste de 18/11/2026)

- O **ID de carga da planilha diária é o número do romaneio** no Fusion.
- O "Relatório Realizado da Carga" tem endereço fixo: `fusiondms.com.br/html/track/gestaoromaneio/get_relatorio_romaneio.php?r=<ID de carga>`. O robô abre esse endereço; não precisa de menus, filtro de data nem impressão em PDF.
- Teste de 18/11: **34 de 34 romaneios lidos**, **544 pedidos** (= TOTAL do dia na planilha), **544 NFs distintas**, 1 NF por pedido, nenhum pedido sem NF, contagem da tabela = cabeçalho em todos.
- Colunas da relação de pedidos (22): Ordem, Pedido, NF, Volume, Chave NFE, Qt Volume, Prenota ERP, Código ERP, Razão Social, Nome Fantasia, Endereço, Nº Endereço, CEP, Telefone, Valor Pedido, Peso, Tipo Pgto., Bairro, Cidade, Ref de Entrega, Restrição de Entrega, Observações.
- **Fonte dos números × fonte das NFs** (19/11/2026): os números (pedidos, realizadas, retornos) vêm **sempre da planilha diária**, que reflete os canhotos que voltaram da entrega. O Fusion serve para **rastrear quais NFs** estiveram em cada rota. O cabeçalho do relatório do Fusion ("N Pedidos", "N Entregas") **não atualiza**: vale só a contagem das linhas de pedido. Diferença entre linhas do Fusion e PEDIDOS da planilha fica só registrada na importação (não vai para o sino).

## B3. O que guardamos e o que não

| Guardamos | Por quê |
|---|---|
| Data da operação, ID de carga (romaneio) | Liga o pedido à operação da planilha (`entregas`: data + id_carga) |
| Ordem | Posição na rota (conferência; útil para saber em que ponto da rota a NF estava) |
| **Pedido** (código) | Identidade do pedido |
| **NF** | O que liga com a base de devoluções |
| Valor do pedido | Conferência com o valor da NF na base de devoluções |
| **Custo / frete** do romaneio (desde 19/11) | Aba Financeiro: custo por rota, custo total e valor líquido (item 73). Campo "CUSTO / FRETE: R$ ..." logo acima da relação dos pedidos |

**Não guardamos**: razão social, nome fantasia, endereço, número, CEP, telefone, peso, volume, chave NFE, códigos ERP, referência/restrição de entrega, observações. O cliente já vem da base de devoluções quando a NF volta; o resto é dado pessoal ou operacional sem uso aqui.

Para facilitar, **o próprio robô passa a extrair só as colunas guardadas** (Ordem, Pedido, NF, Valor) e as contagens do cabeçalho; o restante nem sai da página do Fusion. O arquivo do teste de 18/11, que tem todas as colunas, é apagado depois da migração.

## B4. Fluxo

```
FASE 1 (agora): executável no computador do Igor
──────────────────────────────────────────────
 npm run fusion -- --de AAAA-MM-DD --ate AAAA-MM-DD
   │ 1. IDs de carga do período: banco (entregas); dia ainda fora do banco → planilha Google
   │ 2. Edge abre; o usuário faz o login no Fusion (senha não é guardada)
   │ 3. Para cada ID: abre o relatório, extrai Ordem/Pedido/NF/Valor + contagem do cabeçalho
   │    (pausa de 1,5 s entre relatórios; retoma de onde parou)
   ▼
 Arquivo temporário: dados-locais/fusion/romaneios.json   (fora do git)
   │
   ▼
 Importação "Fusion" (mesma filosofia da porta única)
   │ - compara com o banco e grava SÓ o que mudou (antes/depois)
   │ - registra em `importacoes` com origem `fusion_dms`
   │ - avisos: pedidos do romaneio ≠ PEDIDOS da planilha; romaneio sem operação na planilha
   ▼
 Banco (Supabase): tabela `pedidos`
   │
   ▼
 Uso interno: ciclo das NFs (re-entrega), ligação devolução → operação, conferência

FASE 2 (depois que a fase 1 estiver estável): automático
──────────────────────────────────────────────
 GitHub Actions, todo dia às 22h30 (depois do corte das 22h)
   - login automático com usuário e senha guardados como segredos do GitHub
   - lê os romaneios do dia e grava direto (sem arquivo intermediário)
```

## B5. Modelo de dados

Tabela nova **`pedidos`** (migração 0008):

| Coluna | Tipo | Observação |
|---|---|---|
| `data` | date | Data da **operação** (a da planilha), não a do Fusion: o romaneio pode começar 00:27 do dia |
| `id_carga` | text | Romaneio = ID de carga da planilha |
| `ordem` | int | Posição na rota |
| `pedido` | text | Código do pedido |
| `nf` | text | Número da NF |
| `valor` | numeric | Valor do pedido |
| `importacao_id` | bigint | Importação que gravou/alterou a linha |

- **Chave única**: `data + id_carga + pedido`. O mesmo pedido/NF pode aparecer em vários dias (cada saída para entrega é uma linha): é exatamente isso que mostra a re-entrega.
- Índices em `nf` e em `data, id_carga`.
- Permissões (RLS) iguais às de `entregas`: todos os papéis leem, admin/operador gravam.
- `importacoes.origem` ganha o valor `fusion_dms`.
- `entregas.pedidos` (número da planilha) continua como está; a tabela `pedidos` é o detalhe dele.

Volume: ~550 linhas por dia, ~12 mil por mês. Insignificante para o banco.

Tabela **`custos_romaneio`** (migração 0009, 19/11/2026): `data`, `id_carga` (chave das duas), `custo` ("CUSTO / FRETE" do relatório), `importacao_id`. Um valor por romaneio, gravado na mesma importação dos pedidos, só o que mudou, com antes/depois. O custo é o valor final da rota: não muda depois de emitido, e custos adicionais aparecem na planilha de custos diária (confirmado em 19/11/2026). Romaneios lidos antes de 19/11 ganham o custo na segunda passada: `npm run fusion -- --de ... --ate ... --so-custo`, que relê só os que não têm o custo e não mexe nos pedidos. **Revisto em 10/12/2026:** o Fusion altera o custo quando o romaneio fecha, à noite; vale a primeira leitura, congelada (ver [TRANSPORTADORAS.md](TRANSPORTADORAS.md), migração 0050).

## B6. Regras de uso

**Tentativa de entrega** = a NF aparece num romaneio (dia D, rota R).

**Situação de cada NF** (alimenta o ciclo que já existe em "Andamento das reentregas", sem bloco novo):

| Caso | Situação |
|---|---|
| Última tentativa tem devolução **CANCELAR** na base de devoluções | Cancelada |
| Última tentativa tem devolução **REENTREGA** e a NF ainda não saiu de novo | Aguardando nova saída (em aberto) |
| Última tentativa **sem** devolução naquele dia | **Entregue** (em D, na rota R) |

- **NF que saiu e não voltou está confirmada como entregue** (decisão de 18/11/2026). Só vale depois que a base de devoluções do dia D estiver no banco (vem com o dashboard Excel da manhã seguinte); antes disso, a NF fica "em rota".
- Devolução e tentativa são casadas pela **NF e pela mesma data**: a data da base de devoluções é o dia da saída em que a ocorrência aconteceu, registrada no mesmo dia (decisão de 18/11/2026). Sem tolerância de datas.
- **Como o Fusion trata a reentrega** (confirmado em 19/11/2026 com os dados): a NF que volta para reentrega **sai do romaneio original** e só aparece no romaneio em que foi entregue de fato. Por isso: cancelamento casa com o romaneio do mesmo dia pela NF (71 de 76 casos); reentrega não está no romaneio do dia da ocorrência (a ligação com a operação cai na placa) e aparece no da nova saída (116 casos no dia útil seguinte). E: ao ler de novo um romaneio, **pedidos que saíram dele são removidos** da tabela `pedidos` (com registro na importação), senão a NF seria dada como entregue no dia errado.
- **Ligação devolução → operação**: pela NF (exata). A regra 43 (placa + dia, com aproximação) fica só para NFs que não aparecem em nenhum romaneio.
- **Conferência**: número de pedidos do romaneio ≠ PEDIDOS da planilha vira aviso da importação (sino de notificações).

## B7. Segurança e privacidade

- Senha do Fusion: **fase 1** nunca é guardada (login na janela do robô). **Fase 2**: só como segredo do GitHub (criptografado), igual às chaves do Supabase. Nunca no código, no chat ou no log.
- Sessão do navegador do robô: `dados-locais/fusion-perfil` (fora do git).
- Dados de clientes do relatório (endereço, telefone etc.) **não são extraídos** (B3).
- Log do robô: só contagens e IDs de carga.
- Ritmo: um relatório a cada 1,5 s, para não sobrecarregar o Fusion.
- Robô usa o usuário do Igor, que hoje só é usado para isso. Se a Fusion/Praxio liberar API, ela substitui o robô (mais estável).

## B8. Ordem de construção

1. ~~Robô extrai só as colunas guardadas (B3); apagar o arquivo de teste completo.~~ Feito.
2. ~~Migração 0008 (`pedidos`, origem `fusion_dms`).~~ Feita.
3. ~~Importação Fusion (diff, antes/depois, avisos de conferência).~~ Feita; 18/11 gravado.
4. Carga desde 22/09 (~1.230 romaneios, ~35 min): `npm run fusion -- --de 2026-09-22 --ate 2026-11-17`.
5. Ciclo das NFs com "entregue" inferido (B6) e ligação devolução → operação pela NF.
6. Fase 2 (automático às 22h30), depois de alguns dias estável.

## B9. Decisões de 18/11/2026

1. Data da base de devoluções = dia da saída em que houve a ocorrência (registrada no mesmo dia). Casamento por NF + mesma data.
2. NF que saiu num romaneio e não voltou = **entregue confirmada**.
