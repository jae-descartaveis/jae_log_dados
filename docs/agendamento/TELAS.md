# Agendamento: telas e campos

Levantamento das telas do sistema atual (programa instalado "Controle de Agendamento de Cargas", RM Business Solutions, prints de 25/11/2026) e onde cada campo fica no sistema novo. A **origem de cada dado** (SIG2000, digitação, cálculo) é o próximo passo e vai preencher a coluna "Origem".

> **Situação:** protótipo visual. As telas usam dados fictícios ([src/lib/agendamento/exemplo.ts](../../src/lib/agendamento/exemplo.ts)) e nada é gravado.

## Telas

| Sistema atual | Sistema novo | Arquivo |
|---|---|---|
| Agendamento (formulário + lista) | **Agenda** (`/agendamento`): busca, indicadores do dia, tabela e painel lateral | [Agenda.tsx](../../src/components/agendamento/Agenda.tsx) |
| Salvar / campos do formulário | Painel **Novo agendamento / Editar** | [FormAgendamento.tsx](../../src/components/agendamento/FormAgendamento.tsx) |
| Recebimento (tela própria; botão Recebimento com a linha marcada) | **Recebimento** (`/agendamento/recebimento`), tela própria. Na Agenda, marcar a linha e clicar em **Recebimento** abre a tela com o bloco do agendamento preenchido | [Recebimento.tsx](../../src/components/agendamento/Recebimento.tsx) |
| Pesquisar ("filtre com o número da coluna") e Filtrar | Campo **Buscar** único (fornecedor, OC, NF, senha, produto, placa) + filtros de dia, situação e local + ordenar clicando na coluna | Agenda.tsx |
| Imprimir → "Deseja imprimir o agendamento diário?" | **Agendamento diário** (`/agendamento/relatorio?data=`), impressão pelo navegador em A4 paisagem | [RelatorioDiario.tsx](../../src/components/agendamento/RelatorioDiario.tsx) |
| Parâmetros | **Parâmetros** (`/agendamento/parametros`, só administrador do sistema) | [Parametros.tsx](../../src/components/agendamento/Parametros.tsx) |
| Excluir | Painel do agendamento → Excluir (com confirmação), e também **Cancelar** (fica riscado) e **Reagendar** | [DetalheAgendamento.tsx](../../src/components/agendamento/DetalheAgendamento.tsx) |
| Alterar senha (cadeado) | Minha conta (portal) | já existe |
| Usuário (em Parâmetros) | Usuários (portal), com papel por sistema | já existe |

## Campos do agendamento

| Sistema atual | Campo novo (`Agendamento`, [tipos.ts](../../src/lib/agendamento/tipos.ts)) | Seção no formulário | Origem |
|---|---|---|---|
| Senha | `senha` (5 dígitos, gerada ao salvar) | cabeçalho do painel | cálculo |
| Data Agenda | `dataAgenda` | Entrega | a definir |
| Data Contato | `dataContato` | Entrega | a definir |
| Ordem Compra | `notas[].ordemCompra` | Notas fiscais (por nota) | a definir (SIG2000: pedidos de compra) |
| Fornecedor | `fornecedor` | Pedido | a definir (SIG2000: fornecedores) |
| Comprador | `comprador` | Pedido | a definir |
| Tipo Produto | `notas[].tipoProduto` | Notas fiscais (por nota) | a definir |
| Quantidade | `notas[].quantidade` (volumes) | Notas fiscais (por nota) | a definir |
| Peso (Kg) | `notas[].pesoKg` | Notas fiscais (por nota) | a definir |
| NFS Nota | `notas[].nfNumero` | Notas fiscais (por nota) | a definir |
| NFS Valor | `notas[].nfValor` | Notas fiscais (por nota) | a definir |
| XML (caixa) | `notas[].xml` | Notas fiscais (por nota) | a definir |
| Previsão Tempo Rec. | `previsaoMin` | Entrega | a definir |
| Tipo Veículo | `tipoVeiculo` | Entrega | cadastro |
| Tipo Carga | `tipoCarga` | Entrega | cadastro |
| Local Recebimento | `local` | Entrega | cadastro |
| Quem Solicitou? (texto livre: "zap/fornec", "zap/jae") | `solicitante` (Fornecedor/JAE) + `canal` (WhatsApp/E-mail/Telefone) | Quem solicitou | digitação |
| Estado Agendamento | `estado`: Agendado, Recebido, Cancelado; **Sem baixa** é calculado (agendado com o dia já passado) | badge | a confirmar os estados reais |
| Estado Carga | `estadoCarga`: Aguardando, Em descarga, Recebida | painel | a confirmar os estados reais |
| Tempo Limite / Tempo Total / Tempo Descarga | ainda não usados (cálculo a partir da janela e do recebimento) | — | a definir |
| indice_local, controle_tempo (colunas da lista) | ainda não usados | — | a confirmar o significado |

## Campos do recebimento

| Sistema atual | Campo novo (`Recebimento`) |
|---|---|
| Data Recebimento | `data` |
| Tipo Recebimento (Próprio...) | `tipoRecebimento` |
| Conferente | `conferente` |
| Placa | `placa` |
| NFE Hora Entrada | `horaEntrada` |
| Hora Início Desc. / Hora Fim Desc. | `horaInicioDescarga` / `horaFimDescarga` |
| Qtde pallet | `pallets` |
| NFE Valor Total | `nfeValorTotal` |
| Tipo Carga, Local Recebimento | já estão no agendamento (não repetidos) |
| Bloco "Agendamento" (somente leitura) | o próprio painel mostra os dados do agendamento acima do recebimento |

## Parâmetros

| Sistema atual | Sistema novo |
|---|---|
| Horário Inicial / Final, Almoço, Margem Segurança, Quantidade Box, Tempo por Box | Janela de recebimento, com a **capacidade estimada** de carros por dia calculada na hora |
| Botões de cadastro (Tipo Veículo, Tipo Produto, Tipo Carga, Fornecedor, Comprador, Local Receb., Tipo Receb., Conferente) | Listas editáveis em Parâmetros → Cadastros |
| CNPJ, Razão Social, Portal | a confirmar se são usados |
| Diretórios de exportação (.xlsx, .pdf), logo, impressora de etiqueta, Importar planilha, Sincronização | eram do programa instalado; não se aplicam ao sistema web (impressão e PDF pelo navegador) |

## Relatório "Agendamento diário"

Colunas: Fabricante, Nº NF, Tipo do produto, Ordem de compra, Peso, Volumes e **Portão** (local de recebimento). O **valor saiu** do relatório (pedido de 25/11/2026). **Uma linha por nota** (um carro com 3 notas ocupa 3 linhas). Mostra a contagem de **notas agendadas** (= linhas) e o **total geral** de peso e volumes. Agendamentos cancelados não entram. Impresso em **preto e branco** (logo em preto sólido, faixas cinza no cabeçalho e no total, grade preta).

## Rotina da baixa e reagendamento (informado em 25/11/2026)

- A **baixa** (tela Recebimento) é lançada **no dia seguinte** ao da entrega, para as cargas agendadas que de fato chegaram. Por isso a tela abre em **ontem** e lista o que daquele dia aguarda baixa (ações por linha: **Dar baixa** e **Reagendar**), seguido das baixas já lançadas.
- Agendamento com o dia já passado e sem baixa aparece como **Sem baixa** (marca amarela na linha). A Agenda avisa quantos existem e filtra por eles ("Ver pendentes" / situação "Sem baixa").
- **Cargas sem baixa que passaram do dia são reagendadas:** o Reagendar troca a data, guarda a anterior em `reagendamentos` (aparece como "Reagendado" e no detalhe "Datas anteriores") e volta o agendamento para aguardando. Ainda a confirmar: o reagendamento é sempre manual ou deve ser automático (ex.: virar o dia empurra para o próximo dia útil)?
- Fluxo pela Agenda: marcar a linha (clique) → **Recebimento** na barra de ações → tela Recebimento com o bloco "Agendamento (somente leitura)" preenchido e os campos da chegada para lançar.

## Várias notas por agendamento (informado em 25/11/2026)

- O que o sistema atual chama de "carros agendados" é, na verdade, **notas agendadas**: a contagem é de **linhas**, e um mesmo carro de um fornecedor pode trazer várias notas (ex.: 4 NFs da mesma empresa num carro só).
- Modelo: o **agendamento** é a entrega (senha, fornecedor, comprador, datas, portão, veículo, tipo de carga, quem solicitou, situação, recebimento) e tem **uma ou mais notas** (`notas[]`: OC, NF, produto, volumes, peso, valor, XML).
- **Cadastro:** a seção "Notas fiscais" do formulário tem uma linha por nota, com **Adicionar nota** (a nova já vem com a OC da anterior) e remover. É obrigatório ao menos uma nota com OC e volumes.
- **Agenda:** uma linha por nota. As notas seguintes do mesmo agendamento mostram os dados do carro em cinza, e a primeira mostra "N NFs". Marcar qualquer linha marca o agendamento inteiro. Indicadores: notas agendadas (em N agendamentos), notas recebidas, notas aguardando.
- **Agendamento diário:** uma linha por nota; "Notas agendadas" no cabeçalho.
- **Recebimento:** a baixa é por agendamento (o carro chega uma vez); o valor total da NF-e já vem com a soma das notas, e o bloco somente leitura lista as notas.
