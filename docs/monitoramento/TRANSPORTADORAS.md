# Transportadoras (Monitoramento)

Pedido de 10/12/2026: gravar o valor de cada romaneio por transportadora, e se o ajudante é da transportadora ou não. Com isso vêm três telas:

1. **Transportadoras** na barra superior (`/transportadoras`): custo por transportadora do dia ou da semana, para imprimir, no formato do PDF padrão "Relatório Apuração de Frete - Transportadora" (recebido em 11/12/2026; valores do dia 11/12 conferidos pelo usuário). Por transportadora: ID romaneio, data, valor da carga, Carga ERP, destino, placa, entregas, peso, km e custo do frete, com o total, o valor dos pedidos e custo/valor da carga (%); no fim, km previsto, custo total, valor dos pedidos e %. A mais que o PDF: base, km extra (R$) e ajudantes cobrados (R$). Um só modelo (o consolidado saiu em 11/12). O cabeçalho de cada bloco traz o nome simplificado e o nome completo (`transportadoras.nome_completo`, migração 0056, preenchido direto no banco); nas linhas, só o simplificado.
2. Aba **Transportadoras** no dashboard, ao lado de Rotas: indicadores, custo por transportadora, tabela, custo por dia e os romaneios (com a equipe, a composição do valor e o que conferir).
3. Na aba **Financeiro**, o bloco "Custo por transportadora".

## Qual valor vale (11/12/2026)

**Vale o valor do Fusion assim que o romaneio sai** (primeira leitura do robô, `custos_romaneio.custo`). Acontecem situações específicas que nenhuma regra cobre, então o valor não é recalculado. Depois o Fusion muda o valor sozinho; essa "volta" não entra, fica só para conferência (`custo_ultimo`). Para romaneios antigos que o Fusion já tinha mudado antes da primeira leitura, não há como recuperar (decisão do usuário: não precisa).

A **tabela de valores** serve para explicar o valor (quanto é frete, km excedente e quantos ajudantes foram cobrados) e para mostrar quando ele foge do padrão:

| Parte | Regra (usuário, 11/12/2026) |
|---|---|
| Valor base | 495 bongo, van e sprinter; 340 fiorino. Tabela `tarifas_veiculo`. |
| Km excedente | R$ 2,00 por km acima de 100 km. Omega e Galdencio não cobram. Parâmetros em `parametros_frete` e `transportadoras.cobra_km`. |
| Ajudante da transportadora | 140 Noronha, 170 Galdencio, 160 Barreto, Junior, Marconi e Marcelo. Omega não cobra nada além da base. Dois ajudantes = cobra duas vezes: **pelo valor se sabe quantos foram cobrados** (ex.: 835 = 495 + 2 x 170). Tabela `transportadoras`. |
| Apelidos | ARLINDO e SR. PAULO entram no JUNIOR; DEIVID = BARRETO (código: `APELIDOS` em regras/transportadora.ts). |
| Wemerson | Valor à parte, o que vier no Fusion. |
| Caminhão, toco, rota com valor fechado | O que vier no Fusion ("preço não padrão"). |
| Conecta | R$ 130 por ajudante da Conecta (CONECTA na planilha ou "EXTRA ... CHAPA" no romaneio), em qualquer veículo. Não está no valor do Fusion; linha própria no relatório. |
| Veículo sem `[ ]` | Continua reconhecido (o usuário vai pedir a correção no Fusion) e fica marcado para conferência. |

Na amostra de 01 a 10/12 (260 romaneios de transportadora), a tabela explica 214. Os outros são caminhão 3/4, toco, Kombi, rotas longas (Lagos, Resende, Macaé...) e alguns valores avulsos (ex.: Fiorino que saiu com 495 e o Fusion mudou depois para 340).

Km: "137 KM 731 m" = 137,0731 (4 casas decimais). Em poucos romaneios o Fusion calcula com uma km até 1 km diferente da que mostra; a explicação aceita essa folga.

Código: [regras/custo-transportadora.ts](../../src/lib/monitoramento/regras/custo-transportadora.ts) e [dados/transportadoras.ts](../../src/lib/monitoramento/dados/transportadoras.ts). Os nomes dos ajudantes valem do romaneio; a planilha completa o 2º ajudante e o vínculo.

## Captura assim que sai (11/12/2026)

O agendamento do GitHub atrasa até 2 horas (a leitura das 06:23 roda por volta das 08:15). Por isso a captura do valor roda **neste computador**, pela tarefa "JAE - Fusion romaneios novos" do Agendador de Tarefas: a cada 15 minutos, de segunda a sábado, das 5h às 21h, `npm run fusion -- --automatico --novos` lê só os romaneios de ontem e hoje que ainda não têm o custo congelado. Arquivos: [fusion-novos.bat](../../scripts/monitoramento/fusion-novos.bat) e [criar-tarefa-fusion-novos.ps1](../../scripts/monitoramento/criar-tarefa-fusion-novos.ps1). Log em `dados-locais/fusion/novos.log`. As leituras completas do GitHub continuam (pedidos, cabeçalho, "volta" do valor).

O cabeçalho traz a **Data Término** do romaneio (`romaneios_fusion.data_termino`): se a primeira leitura foi depois do término, o romaneio fica marcado ("o Fusion pode já ter alterado o valor").

## De onde vem

O cabeçalho do "Relatório Realizado da Carga" do Fusion, que o robô já abre (`npm run fusion`):

```
Descrição Veículo: QOX7E93 DAVI IVECO [BARRETO]
Tipo do Veículo: BONGO
Motorista: AJU. FELIPE DANTAS
Ajudante 1: AG. JONES BRAGA (BARRETO)
CUSTO / FRETE: R$ 495,00
```

## Regras (decisões de 10/12/2026)

| Regra | Como funciona |
|---|---|
| Custo congelado | `custos_romaneio.custo` guarda a **primeira leitura** e nunca é sobrescrito; as seguintes vão para `custo_ultimo` e para o histórico `custos_romaneio_leituras`. É o valor do relatório, do dashboard e do Financeiro. |
| Transportadora | O texto entre `[ ]` ou `( )` na Descrição Veículo. Sem colchete, vale a última palavra só se ela já apareceu entre colchetes em outro romaneio (ex.: "PEY1F60 GALDENCIO"); esses casos ficam marcados (`transportadora_sem_colchete`). JAE ou nada = veículo da JAE. |
| Equipe | Os nomes vêm **sempre do romaneio**, não da planilha diária. No Fusion os campos vêm trocados: "Motorista" traz o ajudante e "Ajudante N" traz o motorista agregado. A função vem do prefixo: AG., AGR. ou MOT. = motorista; AJU. ou sem prefixo = ajudante. "EXTRA BONGO - CHAPA" é texto genérico, não pessoa. |
| Ajudante da transportadora | O texto entre `( )` (ou depois de " - ") do ajudante é a mesma transportadora do veículo, ou PRÓPRIO (11/12/2026). JAE ou nada = da JAE; CONECTA = ajudante da Conecta. |

Código: [regras/transportadora.ts](../../src/lib/monitoramento/regras/transportadora.ts) (leitura) e [importacao/fusion.ts](../../src/lib/monitoramento/importacao/fusion.ts) (gravação, só o que mudou, com antes/depois).

## Tabelas (migração 0050)

- `romaneios_fusion`: data, id_carga, descrição do veículo, placa, tipo, transportadora, textos brutos da equipe (`campos_equipe`), equipe lida (`equipe`: nome, função, transportadora, se é da transportadora), número de ajudantes e de ajudantes da transportadora.
- `custos_romaneio` ganha `lido_em` (hora da leitura congelada; vazio = valor recuperado do histórico, hora desconhecida), `custo_ultimo` e `ultimo_lido_em`.
- `custos_romaneio_leituras`: cada leitura com valor diferente da anterior.

A migração recupera o passado pelo antes/depois das importações do Fusion: 76 romaneios voltam ao valor da primeira leitura, e o custo total cai R$ 8.975,32. Ressalva: para o passado, a primeira leitura é a do robô (06:23, 10:13 ou 22:43); rota criada depois das 10:13 pode ter sido lida já fechada.

## Consumo de dados (migração 0055)

- **Só o período consultado**: relatório, dashboard e Financeiro leem os romaneios do intervalo escolhido. A lista de transportadoras conhecidas (para reconhecer veículo sem `[ ]`) vem da tabela `transportadoras`, não do histórico; a captura de 15 min também não lê mais o histórico.
- **Compilação depois de `parametros_frete.dias_detalhe` dias** (padrão 60, o mesmo combinado do Compras): o romaneio passa a guardar só o resultado (preço padrão ou não, base, km extra, ajudantes cobrados, valor dos ajudantes, Conecta e os nomes dos ajudantes num texto curto, `compilado_em`). Saem o texto bruto da equipe (`campos_equipe`, `equipe`) e o histórico de leituras do custo (`custos_romaneio_leituras`). Ficam o valor que vale (`custos_romaneio.custo` e `custo_ultimo`) e os campos do relatório. O relatório de um período antigo sai igual, sem os avisos de conferência.
- Roda junto da captura de 15 min (uma consulta pequena quando não há nada) ou sozinha: `npm run fusion -- --compilar`. Para mudar o prazo: `update parametros_frete set dias_detalhe = 90` (mínimo 7).
- Código: [importacao/compilar-transportadoras.ts](../../src/lib/monitoramento/importacao/compilar-transportadoras.ts); a leitura fica em [dados/transportadoras-carga.ts](../../src/lib/monitoramento/dados/transportadoras-carga.ts) (usada pelas páginas e pelo robô).

## Tabelas (migração 0055)

- `romaneios_fusion` ganha `carga_erp`, `peso`, `valor_carga` e `qtd_entregas` (cabeçalho do Fusion: "Carga ERP: 1694939", "Peso Entregas: 565,73 Kg", "Valores da Carga: R$ 13.743,02", "18 Entregas") e as colunas da compilação.
- `parametros_frete.dias_detalhe` (60).
- Dezembro em diante: depois de aplicar a 0055, `npm run fusion -- --de 2026-12-01 --ate <ontem> --completar` relê os cabeçalhos sem Carga ERP.

## Tabelas (migração 0053)

- `romaneios_fusion` ganha `km` ("418 KM 6033 m" = 418,6033), `destino`, `data_inicio` e `data_termino`.
- `transportadoras`: nome canônico, valor por ajudante, se cobra km, confirmado, observação.
- `tarifas_veiculo`: valor base por tipo de veículo.
- `parametros_frete`: franquia de km (100), valor por km (2,00), valor do ajudante da Conecta (130).

Escrita só para admin (os valores mudam pouco; por enquanto, direto no banco).

## Quando o robô lê

Workflow "Romaneios do Fusion": 06:23, 10:13, 13:13, 16:13, 19:13 e 22:43. As leituras da tarde (desde 10/12/2026) congelam o custo das rotas criadas durante o dia antes do fechamento.

Veículo, equipe, km e destino dos romaneios antigos: `npm run fusion -- --de 2026-09-22 --ate <ontem> --completar` (relê os que ainda não têm o cabeçalho com destino; o custo congelado não muda). Sem a km, o valor de quem cobra km fica sem a explicação (o valor do Fusion vale do mesmo jeito).
