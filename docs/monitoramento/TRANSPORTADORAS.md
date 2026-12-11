# Transportadoras (Monitoramento)

Pedido de 10/12/2026: gravar o valor de cada romaneio por transportadora, e se o ajudante é da transportadora ou não. Com isso vêm três telas:

1. **Transportadoras** na barra superior (`/transportadoras`): custo total por transportadora do dia ou da semana, para imprimir. Layout provisório no padrão do Agendamento diário; o definitivo segue o PDF padrão (**aguardando o PDF**).
2. Aba **Transportadoras** no dashboard, ao lado de Rotas: indicadores, custo por transportadora, tabela, custo por dia e os romaneios (com a equipe e o que conferir).
3. Na aba **Financeiro**, o bloco "Custo por transportadora".

## Custo calculado pela tabela (11/12/2026)

A conferência de 01 a 10/12 mostrou que o Fusion muda o valor nos **dois sentidos**: às vezes soma o ajudante que não deveria, às vezes deixa em 495 um romaneio com ajudante da transportadora (fica sem o valor do ajudante). Por isso o valor do relatório é **calculado pela tabela**; o do Fusion (primeira leitura e a de hoje) fica só para conferência.

| Parte | Regra (usuário, 11/12/2026) |
|---|---|
| Valor base | Pelo tipo do veículo: 495 bongo, van e sprinter; 340 fiorino; Kombi 255 (a confirmar). Tabela `tarifas_veiculo`. |
| Km excedente | R$ 2,00 por km acima de 100 km, só para quem cobra (Marconi, Marcelo, Arlindo, Noronha, Barreto, Deivid). Omega e Galdencio não cobraram nos dados de dezembro. **A confirmar.** Parâmetros em `parametros_frete`, `transportadoras.cobra_km`. |
| Ajudante da transportadora | 140 Noronha, 170 Galdencio, 160 Deivid, Arlindo, Marconi e Marcelo. Barreto 160 a confirmar. Conta o ajudante marcado com a transportadora ou **PRÓPRIO** ("próprio é da transportadora mesmo"), no romaneio ou na planilha diária. Tabela `transportadoras`. |
| Conecta | R$ 130 por ajudante da Conecta (CONECTA na planilha ou "EXTRA ... CHAPA" no romaneio), em qualquer veículo. Linha própria no relatório. |
| Apelidos | ARLINDO e JUNIOR são a mesma transportadora (vale ARLINDO). |
| Fora da tabela | Veículo sem valor base (caminhão 3/4, toco) e rota longa com valor fechado (Lagos 1.430, Resende 1.540...) usam o frete da **primeira leitura** do Fusion e somam os ajudantes; ficam marcados para conferência. Rota fechada = o Fusion está acima do que a tabela explica (base + km + 0 a 3 ajudantes). |

Código: [regras/custo-transportadora.ts](../../src/lib/monitoramento/regras/custo-transportadora.ts) (cálculo) e [dados/transportadoras.ts](../../src/lib/monitoramento/dados/transportadoras.ts) (leitura do banco). Os nomes dos ajudantes valem do romaneio; a planilha completa o 2º ajudante e o vínculo (PRÓPRIO, CONECTA).

Na amostra de 01 a 10/12 (260 romaneios de transportadora): 111 batem com a tabela sem nenhum ponto, 24 só dependem do km excedente a confirmar, 59 diferem do Fusion pela quantidade de ajudantes da transportadora, 60 têm veículo sem `[ ]` no Fusion, 21 usam o frete do Fusion (caminhão/toco) e 16 são rota com valor fechado.

Valores ainda a confirmar ficam com `confirmado = false` nas tabelas e aparecem no rodapé do relatório e na aba do dashboard.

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
| Custo congelado | `custos_romaneio.custo` guarda a **primeira leitura** e nunca é sobrescrito; as seguintes vão para `custo_ultimo` e para o histórico `custos_romaneio_leituras`. Desde 11/12/2026 o relatório de transportadoras usa o valor calculado pela tabela (acima); a primeira leitura só entra como frete quando a tabela não explica o valor. O Financeiro continua mostrando o frete do Fusion (primeira leitura). |
| Transportadora | O texto entre `[ ]` ou `( )` na Descrição Veículo. Sem colchete, vale a última palavra só se ela já apareceu entre colchetes em outro romaneio (ex.: "PEY1F60 GALDENCIO"); esses casos ficam marcados (`transportadora_sem_colchete`). JAE ou nada = veículo da JAE. |
| Equipe | Os nomes vêm **sempre do romaneio**, não da planilha diária. No Fusion os campos vêm trocados: "Motorista" traz o ajudante e "Ajudante N" traz o motorista agregado. A função vem do prefixo: AG., AGR. ou MOT. = motorista; AJU. ou sem prefixo = ajudante. "EXTRA BONGO - CHAPA" é texto genérico, não pessoa. |
| Ajudante da transportadora | O texto entre `( )` (ou depois de " - ") do ajudante é a mesma transportadora do veículo, ou PRÓPRIO (11/12/2026). JAE ou nada = da JAE; CONECTA = ajudante da Conecta. |

Código: [regras/transportadora.ts](../../src/lib/monitoramento/regras/transportadora.ts) (leitura) e [importacao/fusion.ts](../../src/lib/monitoramento/importacao/fusion.ts) (gravação, só o que mudou, com antes/depois).

## Tabelas (migração 0050)

- `romaneios_fusion`: data, id_carga, descrição do veículo, placa, tipo, transportadora, textos brutos da equipe (`campos_equipe`), equipe lida (`equipe`: nome, função, transportadora, se é da transportadora), número de ajudantes e de ajudantes da transportadora.
- `custos_romaneio` ganha `lido_em` (hora da leitura congelada; vazio = valor recuperado do histórico, hora desconhecida), `custo_ultimo` e `ultimo_lido_em`.
- `custos_romaneio_leituras`: cada leitura com valor diferente da anterior.

A migração recupera o passado pelo antes/depois das importações do Fusion: 76 romaneios voltam ao valor da primeira leitura, e o custo total cai R$ 8.975,32. Ressalva: para o passado, a primeira leitura é a do robô (06:23, 10:13 ou 22:43); rota criada depois das 10:13 pode ter sido lida já fechada.

## Tabelas (migração 0053)

- `romaneios_fusion` ganha `km` ("418 KM 6033 m" = 418,6033) e `destino`.
- `transportadoras`: nome, valor por ajudante, se cobra km, confirmado, observação.
- `tarifas_veiculo`: valor base por tipo de veículo.
- `parametros_frete`: franquia de km, valor por km, valor do ajudante da Conecta.

Escrita só para admin (os valores mudam pouco; por enquanto, direto no banco).

## Quando o robô lê

Workflow "Romaneios do Fusion": 06:23, 10:13, 13:13, 16:13, 19:13 e 22:43. As leituras da tarde (desde 10/12/2026) congelam o custo das rotas criadas durante o dia antes do fechamento.

Veículo, equipe, km e destino dos romaneios antigos: `npm run fusion -- --de 2026-09-22 --ate <ontem> --completar` (relê os que ainda não têm o cabeçalho com destino; o custo congelado não muda). Sem a km, quem cobra km fica com o frete do Fusion e marcado para conferência.
