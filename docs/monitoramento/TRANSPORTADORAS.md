# Transportadoras (Monitoramento)

Pedido de 10/12/2026: gravar o valor de cada romaneio por transportadora, e se o ajudante é da transportadora ou não. Com isso vêm três telas:

1. Uma aba na barra superior com o custo total por transportadora, do dia ou da semana, no formato do PDF padrão (**aguardando o PDF**).
2. Uma aba "Transportadoras" no dashboard, ao lado de Rotas.
3. Na aba Financeiro, o custo separado por transportadora.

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
| Custo congelado | O valor certo é o do romaneio recém-gerado (padrão 495). Quando o romaneio fecha, à noite, o Fusion soma sozinho o valor de um ajudante (140, 160 ou 170), mesmo quando o ajudante não é da transportadora. Por isso vale a **primeira leitura**: `custos_romaneio.custo` nunca é sobrescrito. As leituras seguintes vão para `custo_ultimo` e para o histórico `custos_romaneio_leituras`. |
| Transportadora | O texto entre `[ ]` ou `( )` na Descrição Veículo. Sem colchete, vale a última palavra só se ela já apareceu entre colchetes em outro romaneio (ex.: "PEY1F60 GALDENCIO"); esses casos ficam marcados (`transportadora_sem_colchete`). JAE ou nada = veículo da JAE. |
| Equipe | Os nomes vêm **sempre do romaneio**, não da planilha diária. No Fusion os campos vêm trocados: "Motorista" traz o ajudante e "Ajudante N" traz o motorista agregado. A função vem do prefixo: AG., AGR. ou MOT. = motorista; AJU. ou sem prefixo = ajudante. "EXTRA BONGO - CHAPA" é texto genérico, não pessoa. |
| Ajudante da transportadora | O texto entre `( )` (ou depois de " - ") do ajudante é a mesma transportadora do veículo. PRÓPRIO, JAE, CONECTA ou nada = não é da transportadora. |

Código: [regras/transportadora.ts](../../src/lib/monitoramento/regras/transportadora.ts) (leitura) e [importacao/fusion.ts](../../src/lib/monitoramento/importacao/fusion.ts) (gravação, só o que mudou, com antes/depois).

## Tabelas (migração 0050)

- `romaneios_fusion`: data, id_carga, descrição do veículo, placa, tipo, transportadora, textos brutos da equipe (`campos_equipe`), equipe lida (`equipe`: nome, função, transportadora, se é da transportadora), número de ajudantes e de ajudantes da transportadora.
- `custos_romaneio` ganha `lido_em` (hora da leitura congelada; vazio = valor recuperado do histórico, hora desconhecida), `custo_ultimo` e `ultimo_lido_em`.
- `custos_romaneio_leituras`: cada leitura com valor diferente da anterior.

A migração recupera o passado pelo antes/depois das importações do Fusion: 76 romaneios voltam ao valor da primeira leitura, e o custo total cai R$ 8.975,32. Ressalva: para o passado, a primeira leitura é a do robô (06:23, 10:13 ou 22:43); rota criada depois das 10:13 pode ter sido lida já fechada.

## Quando o robô lê

Workflow "Romaneios do Fusion": 06:23, 10:13, 13:13, 16:13, 19:13 e 22:43. As leituras da tarde (desde 10/12/2026) congelam o custo das rotas criadas durante o dia antes do fechamento.

Veículo e equipe dos romaneios antigos: `npm run fusion -- --de 2026-09-22 --ate <ontem> --completar` (relê só os que ainda não têm o cabeçalho; o custo congelado não muda).
