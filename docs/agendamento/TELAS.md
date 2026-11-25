# Agendamento: telas e campos

Levantamento das telas do sistema atual (programa instalado "Controle de Agendamento de Cargas", RM Business Solutions, prints de 25/11/2026) e onde cada campo fica no sistema novo. A **origem de cada dado** (SIG2000, digitação, cálculo) é o próximo passo e vai preencher a coluna "Origem".

> **Situação:** protótipo visual. As telas usam dados fictícios ([src/lib/agendamento/exemplo.ts](../../src/lib/agendamento/exemplo.ts)) e nada é gravado.

## Telas

| Sistema atual | Sistema novo | Arquivo |
|---|---|---|
| Agendamento (formulário + lista) | **Agenda** (`/agendamento`): busca, indicadores do dia, tabela e painel lateral | [Agenda.tsx](../../src/components/agendamento/Agenda.tsx) |
| Salvar / campos do formulário | Painel **Novo agendamento / Editar** | [FormAgendamento.tsx](../../src/components/agendamento/FormAgendamento.tsx) |
| Recebimento (outra tela) | Painel do agendamento → **Registrar recebimento** | [DetalheAgendamento.tsx](../../src/components/agendamento/DetalheAgendamento.tsx) |
| Pesquisar ("filtre com o número da coluna") e Filtrar | Campo **Buscar** único (fornecedor, OC, NF, senha, produto, placa) + filtros de dia, situação e local + ordenar clicando na coluna | Agenda.tsx |
| Imprimir → "Deseja imprimir o agendamento diário?" | **Agendamento diário** (`/agendamento/relatorio?data=`), impressão pelo navegador em A4 paisagem | [RelatorioDiario.tsx](../../src/components/agendamento/RelatorioDiario.tsx) |
| Parâmetros | **Parâmetros** (`/agendamento/parametros`, só administrador do sistema) | [Parametros.tsx](../../src/components/agendamento/Parametros.tsx) |
| Excluir | Painel do agendamento → Excluir (com confirmação), e também **Cancelar** e **Não compareceu**, que mantêm o histórico | DetalheAgendamento.tsx |
| Alterar senha (cadeado) | Minha conta (portal) | já existe |
| Usuário (em Parâmetros) | Usuários (portal), com papel por sistema | já existe |

## Campos do agendamento

| Sistema atual | Campo novo (`Agendamento`, [tipos.ts](../../src/lib/agendamento/tipos.ts)) | Seção no formulário | Origem |
|---|---|---|---|
| Senha | `senha` (5 dígitos, gerada ao salvar) | cabeçalho do painel | cálculo |
| Data Agenda | `dataAgenda` | Entrega | a definir |
| Data Contato | `dataContato` | Entrega | a definir |
| Ordem Compra | `ordemCompra` | Pedido | a definir (SIG2000: pedidos de compra) |
| Fornecedor | `fornecedor` | Pedido | a definir (SIG2000: fornecedores) |
| Comprador | `comprador` | Pedido | a definir |
| Tipo Produto | `tipoProduto` | Pedido | a definir |
| Quantidade | `quantidade` (volumes) | Carga e nota fiscal | a definir |
| Peso (Kg) | `pesoKg` | Carga e nota fiscal | a definir |
| NFS Nota | `nfNumero` | Carga e nota fiscal | a definir |
| NFS Valor | `nfValor` | Carga e nota fiscal | a definir |
| XML (caixa) | `xml` | Carga e nota fiscal | a definir |
| Previsão Tempo Rec. | `previsaoMin` | Entrega | a definir |
| Tipo Veículo | `tipoVeiculo` | Entrega | cadastro |
| Tipo Carga | `tipoCarga` | Entrega | cadastro |
| Local Recebimento | `local` | Entrega | cadastro |
| Quem Solicitou? (texto livre: "zap/fornec", "zap/jae") | `solicitante` (Fornecedor/JAE) + `canal` (WhatsApp/E-mail/Telefone) | Quem solicitou | digitação |
| Estado Agendamento | `estado`: Agendado, Recebido, Cancelado, Não compareceu | badge | a confirmar os estados reais |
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

Mesmas colunas do relatório atual (Fabricante, Nº NFS, Tipo do produto, Ordem de compra, Peso, Volumes, Valor), mais o **Local**, com a contagem de **carros agendados** e o **total geral**. Agendamentos cancelados não entram.
