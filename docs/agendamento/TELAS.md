# Agendamento: telas e campos

Levantamento das telas do sistema atual (programa instalado "Controle de Agendamento de Cargas", RM Business Solutions, prints de 25/11/2026) e onde cada campo fica no sistema novo. Tudo é digitado no próprio sistema: a busca de dados da OC no SIG2000 foi **cancelada** (26/11/2026). Início e fim da contagem vão passar a vir do WMS (a definir).

> **Situação:** protótipo visual. As telas usam dados fictícios ([src/lib/agendamento/exemplo.ts](../../src/lib/agendamento/exemplo.ts)) e nada é gravado.

## Telas

| Sistema atual | Sistema novo | Arquivo |
|---|---|---|
| Agendamento (formulário + lista) | **Agenda** (`/agendamento`): busca, indicadores do dia, tabela e painel lateral | [Agenda.tsx](../../src/components/agendamento/Agenda.tsx) |
| Salvar / campos do formulário | Painel **Novo agendamento / Editar** | [FormAgendamento.tsx](../../src/components/agendamento/FormAgendamento.tsx) |
| Recebimento (tela própria; botão Recebimento com a linha marcada) | **Recebimento** (`/agendamento/recebimento`), tela própria. Na Agenda, marcar a linha e clicar em **Recebimento** abre a tela com o bloco do agendamento preenchido | [Recebimento.tsx](../../src/components/agendamento/Recebimento.tsx) |
| Pesquisar ("filtre com o número da coluna") e Filtrar | Campo **Buscar** único (fornecedor, OC, NF, senha, produto, placa) + filtros de dia, situação e local + ordenar clicando na coluna | Agenda.tsx |
| Imprimir → "Deseja imprimir o agendamento diário?" | **Agendamento diário** (`/agendamento/relatorio?data=`), impressão pelo navegador em A4 paisagem | [RelatorioDiario.tsx](../../src/components/agendamento/RelatorioDiario.tsx) |
| Parâmetros | **Parâmetros** (`/agendamento/parametros`, administrador e operador; operador desde 08/12/2026, migração 0045) | [Parametros.tsx](../../src/components/agendamento/Parametros.tsx) |
| Excluir | Barra da Agenda → Excluir (linha marcada, com confirmação; 30/11/2026) ou painel do agendamento → Excluir, e também **Cancelar** (fica riscado) e **Reagendar** | [DetalheAgendamento.tsx](../../src/components/agendamento/DetalheAgendamento.tsx) |
| Alterar senha (cadeado) | Minha conta (portal) | já existe |
| Usuário (em Parâmetros) | Usuários (portal), com papel por sistema | já existe |

## Campos do agendamento

| Sistema atual | Campo novo (`Agendamento`, [tipos.ts](../../src/lib/agendamento/tipos.ts)) | Seção no formulário | Origem |
|---|---|---|---|
| Senha | `senha` (5 dígitos, gerada ao salvar) | cabeçalho do painel | cálculo |
| Data Agenda | `dataAgenda` | Entrega | a definir |
| Data Contato | `dataContato` | Entrega | a definir |
| Ordem Compra | `notas[].ordemCompra` | Notas fiscais (por nota) | digitação |
| Fornecedor | `fornecedor` | Pedido | digitação (sugestões dos Parâmetros; nome novo vira opção) |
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
| NFE Hora Entrada | `horaChegada` (horário de chegada) |
| Hora Início Desc. | `horaEntradaDescarga` (entrada para descarga) |
| (não existia) | `horaInicioContagem` / `horaFimContagem` (virão do WMS) |
| Hora Fim Desc. | `horaSaida` (horário de saída; no histórico, o fim da descarga) |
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

- A **baixa** (tela Recebimento) é lançada **no dia seguinte** ao da entrega, para as cargas agendadas que de fato chegaram. A tela abre no **dia atual** (desde 26/11/2026); quem dá baixa clica em **Ontem** ou ajusta a data. Ela lista o que daquele dia aguarda baixa (revisão de 26/11/2026): uma tabela só com as cargas do dia, os **5 horários sempre à mostra e editáveis na linha** (gravam ao sair do campo) e a coluna **Entrega**. Ações: **Dar baixa** (formulário completo), **Recebido** (entregue, sem abrir o formulário) e **Não entregue**; a não entregue ganha **Reagendar** e **Cancelar** e, sem nenhum dos dois, continua como não entregue (situação `nao_entregue`, migração 0021). Indicadores no topo: notas recebidas/totais, notas aguardando baixa, não entregues, tempo médio de descarga.
- Agendamento com o dia já passado e sem baixa aparece como **Sem baixa** (marca amarela na linha). A Agenda avisa quantos existem e filtra por eles ("Ver pendentes" / situação "Sem baixa").
- **Cargas sem baixa que passaram do dia são reagendadas:** o Reagendar troca a data, guarda a anterior em `reagendamentos` (aparece como "Reagendado" e no detalhe "Datas anteriores") e volta o agendamento para aguardando. Ainda a confirmar: o reagendamento é sempre manual ou deve ser automático (ex.: virar o dia empurra para o próximo dia útil)?
- Fluxo pela Agenda: marcar a linha (clique) → **Recebimento** na barra de ações → tela Recebimento com o bloco "Agendamento (somente leitura)" preenchido e os campos da chegada para lançar.

## Várias notas por agendamento (informado em 25/11/2026)

- O que o sistema atual chama de "carros agendados" é, na verdade, **notas agendadas**: a contagem é de **linhas**, e um mesmo carro de um fornecedor pode trazer várias notas (ex.: 4 NFs da mesma empresa num carro só).
- Modelo: o **agendamento** é a entrega (senha, fornecedor, comprador, datas, portão, veículo, tipo de carga, quem solicitou, situação, recebimento) e tem **uma ou mais notas** (`notas[]`: OC, NF, produto, volumes, peso, valor, XML).
- **Cadastro:** a seção "Notas fiscais" do formulário tem uma linha por nota, com **Adicionar nota** (a nova já vem com a OC da anterior) e remover. É obrigatório ao menos uma nota. Quais campos são obrigatórios é marcado em Parâmetros → Campos obrigatórios (migração 0066, 14/12/2026); o padrão é fornecedor, OC e volumes de cada nota.
- **Agenda:** uma linha por nota. As notas seguintes do mesmo agendamento mostram os dados do carro em cinza, e a primeira mostra "N NFs". Marcar qualquer linha marca o agendamento inteiro. Indicadores: notas agendadas (em N agendamentos), notas recebidas, notas aguardando.
- **Agendamento diário:** uma linha por nota; "Notas agendadas" no cabeçalho.
- **Recebimento:** a baixa é por agendamento (o carro chega uma vez); o valor total da NF-e já vem com a soma das notas, e o bloco somente leitura lista as notas.

## Revisão de 26/11/2026

- **Agenda:** os indicadores "Notas recebidas" e "Notas aguardando" foram para o Recebimento. Abaixo da tabela, o **tempo de recebimento por portão**: cada portão tem a janela útil do dia (fim − início − almoço); local com dois portões (ex.: "PORTÕES 85/89") ocupa o tempo inteiro nos dois. O tempo de cada portão é só a soma da previsão informada nos agendamentos (sem margem de segurança nem tempo padrão; sem previsão conta 0). O cálculo geral do dia continua no topo.
- **Novo agendamento:** fornecedor, comprador, portão, veículo, carga, produto e quem solicitou são campos digitáveis com sugestões dos Parâmetros; um valor novo é gravado como opção ao salvar.
- **Tempo por nota (26/11/2026):** com mais de uma nota, a tabela de notas ganha a coluna "Tempo (min)" ao lado do peso; o tempo já digitado na previsão vai para a primeira nota. A previsão do agendamento vira a soma dos tempos das notas (campo só leitura) e é essa soma que entra no tempo do portão e do dia. Com uma nota só, a previsão é digitada como antes.
- **Horários da baixa:** chegada, entrada para descarga, início da contagem, fim da contagem, saída. Tempos calculados: espera no pátio (chegada → entrada para descarga), tempo de descarga (entrada para descarga → saída), contagem, operação (chegada → saída) e descarga × previsão.
- **Ao vivo** (`/agendamento/ao-vivo`): cargas de hoje por etapa, pelo último horário lançado: aguardando chegada, no pátio, descarregando, em contagem, aguardando saída (contagem encerrada e sem horário de saída, 30/11/2026), entrega finalizada (só com horário de saída), não entregue.
- **Baixa com várias notas** (30/11/2026): o formulário mostra Nota 1, Nota 2... com valor da NF-e e conferente de cada uma (e a contagem do WMS). O recebimento guarda a soma dos valores e os nomes dos conferentes (migração 0028). Atualiza a cada minuto.
- **Dashboard** (`/agendamento/dashboard`): pedidos (notas) por dia separados em entregues, não entregues e agendados; % entregue; tempo de operação por dia; tempos médios por etapa; notas por portão; fornecedores com mais notas. Período no padrão do Monitoramento: visão diária, semanal ou mensal e os períodos marcados (nenhum = todo o histórico); abre no mês atual e inclui os dias futuros já agendados. Barras: entregues, não entregues e agendados.

## WMS (26/11/2026)

- **Fonte:** WMS Nexus, que por trás é a API REST do TOTVS Protheus (`conferencia_nf_entrada/status`, empresa 31, filial 0101, por data). Só leitura, login por token (usuário em `WMS_USUARIO` / `WMS_SENHA`).
- **Regra:** a conferência é por NF. Início da contagem = primeiro produto lançado; fim = último produto lançado, quando a conferência está concluída como no WMS: 100% contada (cada produto com a quantidade contada igual à da nota) ou finalizada no WMS, mesmo com divergência. Conferência parcial (contada a menos e sem finalização, mesmo que todos os produtos já tenham horário) = contagem em andamento: tem início e fica sem fim (27/11/2026). Um item só, bipado e concluído, tem início = fim. Acompanhamento (27/11/2026): se a sincronização viu a nota em andamento depois do fim que o WMS informou (caso da ANIN: fim 09:07 com a conferência aberta até 12h), o fim passa a ser o horário em que o sistema a viu concluída; o fim do WMS fica guardado e aparece no detalhe como "WMS HH:MM". A NF do WMS vem com zeros à esquerda; a comparação ignora os zeros.
- **Onde grava:** em cada nota (`ag_notas.hora_inicio_contagem` / `hora_fim_contagem`) e, no carro, o primeiro início e o último fim das NFs (`ag_recebimentos`). Esses campos vêm só do WMS: ficam travados na tela e o salvar nunca os sobrescreve.
- **Quando:** a cada minuto com o Ao vivo ou o Recebimento aberto, com a aba visível e no horário de atualização (o servidor consulta no máximo uma vez por minuto por dia) e a cada 10 minutos, das 07h às 18h50, de segunda a sexta, pelo robô do GitHub (`wms-agendamento.yml`).
- **Falhas passageiras** (07/12/2026): em 07/12 o robô falhou às 09:26 e às 14:26 (3 falhas em 78 execuções). As duas coincidem com a hora de renovar o login, que vale 1 hora; a mensagem de erro se perdeu, então essa é a causa provável, não confirmada. A consulta agora tenta de novo:
  - **Login recusado (401):** faz um novo login. Se o robô e uma tela renovam ao mesmo tempo, usa o token que o outro acabou de gravar.
  - **Falha de rede, tempo esgotado ou erro 5xx:** espera e tenta outra vez. O robô faz 3 tentativas, com 5 s e 15 s de espera e limite de 30 s por chamada. A tela faz 2 tentativas, com limite de 12 s, porque a rota tem 30 s e ela já repete a cada minuto.
  - **Último erro do dia:** fica em `ag_wms_sincronizacao.ultimo_erro` / `ultimo_erro_em` (migração 0044). A execução seguinte, mesmo com sucesso, não apaga.
- **Dashboard:** tempos calculados POR NF (cada NF conta uma vez; chegada, entrada e saída do carro, contagem da NF). Tempo por etapa (espera no pátio, até a contagem, contagem, após a contagem, operação) e, em seção própria, tempo por volume (faixas pelos volumes da NF; contagem e descarga por 100 volumes).

## NF-e da contabilidade (02/12/2026)

Itens das notas de entrada **desde o agendamento**, sem esperar a nota chegar no WMS.

- **Fonte:** API de NF-e do Grupo JAE (contabilidade), `JAE_NFE_API_URL` (HTTP, sem TLS). Login por CNPJ + e-mail + código de acesso (`JAE_NFE_API_CNPJ`, `_EMAIL`, `_CODIGO`); token de 15 minutos. A credencial atual só enxerga a JAE Ilha.
- **Limites:** a API não busca por número nem por chave, só lista por período; o XML aceita **5 chamadas por minuto**. Por isso as notas ficam no banco e as telas leem de lá.
- **Banco** (migração 0030): `ag_nfe` (cabeçalho, uma linha por chave de acesso), `ag_nfe_itens` (código, EAN, descrição, NCM, CFOP, unidade, quantidade, valores, pedido `xPed`/`nItemPed`) e `ag_nfe_sincronizacao` (uma linha por execução). Só as notas emitidas por terceiros para o grupo (Type 1 na API). O XML bruto não é guardado: `file_id` permite baixá-lo de novo.
- **Régua:** sem retroativos. Itens só para agendamentos com data a partir de **30/11/2026** (`INICIO_NFE` em regras.ts); antes disso o número da NF não abre nada.
- **Onde roda (02/12/2026):** a API só aceita conexões do Brasil; GitHub Actions e Vercel ficam nos EUA e recebem "fetch failed". Por isso o robô roda **neste computador** (o do Igor), pelas tarefas **"JAE - NF-e do Agendamento 09h"**, **10h30**, **12h**, **15h**, **16h** e **17h** do Agendador de Tarefas do Windows (uma por horário), que chama `scripts/agendamento/nfe-sincronizar.bat` (log em `dados-locais/nfe/sincronizacao.log`). O computador precisa estar ligado e com o usuário logado; horário perdido é coberto pelo seguinte (cada execução olha os últimos 5 dias). O workflow `nfe-agendamento.yml` ficou só manual. O caminho do .bat tem espaço (`dashboard mod`) e precisa ir **entre aspas** na ação da tarefa: em 09/12/2026 as tarefas foram recriadas sem aspas e falharam (0x80070002) até 10/12; depois de mexer nelas, conferir o resultado 0 e a tabela `ag_nfe_sincronizacao`.
- **Botão "Buscar notas na contabilidade" (10/12/2026, migração 0051):** no cabeçalho da Agenda e do Recebimento (administrador e operador; o leitor vê só a situação). Pede na hora a **mesma sincronização dos horários fixos** (últimos 5 dias: cabeçalhos de todas as notas de fornecedor e itens das NFs agendadas, até 40 XMLs, alguns minutos). Ao lado, a situação: pedido na fila, buscando, resultado (quantas notas, novas, itens baixados) ou a hora da última busca. Pedido tipo `geral` em `ag_nfe_pedidos`, atendido pelo mesmo robô abaixo.
- **Botão "Buscar agora" (10/12/2026, migração 0051):** nos itens da NF, quando a nota não chegou ou está sem itens. Como o site não alcança a API, os dois botões só gravam um pedido em `ag_nfe_pedidos`; a tarefa **"JAE - NF-e pedidos da tela"** deste computador (a cada 2 minutos, seg–sex 7h–19h, sem janela; criada por `scripts/agendamento/criar-tarefa-pedidos.ps1`) roda `scripts/agendamento/nfe-pedidos.bat`, que lista na API os 10 dias antes da data agendada e baixa o XML daquela NF (log em `dados-locais/nfe/pedidos.log`, só quando há pedido). A tela acompanha o pedido a cada 10 s e mostra o resultado (achou, não achou, erro); pedido há mais de 5 min na fila avisa que o computador pode estar desligado. Pedido repetido da mesma nota enquanto está na fila não duplica; pedido "rodando" há mais de 15 min volta para a fila. Perfil leitor não pede.
- **Robô:** às 9h, 10h30, 12h, 15h, 16h e 17h, de segunda a sexta (02/12/2026; 10h30 e 16h e sem sábado desde 09/12/2026). Lista os últimos 5 dias e grava os cabeçalhos de todas as notas de fornecedor (inclusive cancelamentos). Baixa o XML só das NFs que estão em agendamentos da régua e ainda não têm itens, no máximo 40 por execução (as mais recentes primeiro). NF digitada no agendamento depois: a próxima execução baixa os itens.
- **Na tela:** na tabela de notas (painel da Agenda e bloco do Recebimento), o número da NF abre os itens logo abaixo. A nota é achada pelo **número da NF**, emissão entre 60 dias antes e 7 dias depois da data agendada e, se houver mais de uma, o **emitente mais parecido com o fornecedor** do agendamento. Avisos: emitente que não lembra o fornecedor, outra NF com o mesmo número, nota cancelada. Sem a nota no banco: "Nota ainda não disponível na contabilidade", com o botão **Buscar agora** (ver acima) e, se houver, as **notas recentes do mesmo fornecedor** na contabilidade (15 dias antes a 7 depois da data agendada), para pegar número digitado diferente (ex.: 000189 no agendamento e 1000189 na nota).
- **Rodar à mão:** `npx tsx scripts/agendamento/nfe-sincronizar.ts [dias]` ou `... AAAA-MM-DD AAAA-MM-DD --limite 200` (lê o `.env.local`).
- **Depois:** `xPed`/`nItemPed` ficam guardados para cruzar com os pedidos de compra do SIG2000.

## Equipe de conferência (26/11/2026)

- **Onde:** Recebimento, abaixo da listagem. Sempre a equipe de **hoje**, mesmo vendo outro dia.
- **Campos obrigatórios** (14/12/2026, migração 0066, coluna `ag_parametros.campos_obrigatorios`): Parâmetros → "Campos obrigatórios no Novo agendamento" tem um marcador por campo do formulário (fornecedor, comprador, data do contato, portão, previsão, veículo, carga, OC, NF, produto, volumes, peso, tempo da nota, XML recebido, quem solicitou). Marcado = obrigatório, com asterisco no formulário; desmarcado = opcional. A data agendada é sempre obrigatória. Vale ao criar e ao editar; nos campos da nota, para cada nota. Lista dos campos em [obrigatorios.ts](../../src/lib/agendamento/obrigatorios.ts).
- **Conferentes:** Parâmetros → Conferentes (tabela `ag_conferentes`, migração 0024), cada um com o **usuário no WMS** (sai do nome: Jorge Henrique = jorge.henrique; dá para corrigir). Lista inicial: Cicero, Jorge Henrique, Hallace, Fellipe, Silas, Wanderson, Luis Claudio. Conferentes do sistema antigo ficaram guardados como inativos.
- **Situações** (`ag_equipe_dia`; sem linha = livre): **Livre**; **Conferindo** (alocado num recebimento de hoje, à mão pelo botão Alocar ou pelo WMS); **Ocupado** (outra demanda: fica assim até alguém mudar, o WMS não mexe); **Faltou** (ausente no dia, o WMS não mexe).
- **Pelo WMS** (a cada sincronização do dia de hoje): quem lançou produto numa conferência iniciada (com início e sem fim) passa a Conferindo naquele fornecedor/NF; quando a conferência termina, volta a Livre. Alocação feita à mão volta a Livre quando a contagem do recebimento alocado termina.
- **Alertas:** os avisos em faixa do Agendamento (limite do dia estourado, cargas sem baixa, baixa antes do dia seguinte, aviso de limite no formulário) foram retirados a pedido (26/11/2026). Continuam a barra de tempo do dia, o tempo por portão e a marca "Acima do limite" na tabela.

## Recebimento: ordem fixa e Desfazer (26/11/2026)

- A tabela do dia fica em **ordem fixa** (fornecedor, depois ordem de criação): marcar Recebido, Não entregue ou cancelar não muda a linha de lugar.
- **Não entregue** grava na hora e já abre, na própria linha, as opções **Reagendar** (nova data) e **Cancelar agendamento** (motivo opcional). Fechar sem escolher deixa como não entregue.
- Depois de reagendar ou cancelar, a linha mostra **Desfazer**, que desfaz essa operação (volta a não entregue e reabre as opções); não é cancelar a nota. O reagendado continua no mesmo lugar ("Reagendado p/ dd/mm") até sair da tela.
- O formulário do **Dar baixa** abre logo abaixo da tabela, acima da equipe de conferência.

## Migração oficial e extração da base (26/11/2026)

- **Migração oficial:** a base foi atualizada pelo arquivo final do sistema antigo (`AgendamentoRM.sqlite`) com `importar-legado.ts`. Regra: o arquivo vence em tudo o que sabe (datas, fornecedor, NF, portão, previsão, baixa, recebido); quando o arquivo só diz "agendado" e o sistema novo já avançou (recebido, não entregue, cancelado, reagendado), fica o sistema novo; contagem do WMS, horários lançados e tempo por nota são preservados (notas atualizadas no lugar). Baixas vindas do antigo ficam como lançadas. `--comparar` mostra as diferenças sem gravar.
- **Extração da base completa:** Parâmetros → "Exportar base completa (.xlsx)" (administrador e operador). O arquivo é montado no navegador (passa de 7 MB, acima do limite de resposta da Vercel). Abas: **Notas** (uma linha por nota com agendamento, baixa e contagem do WMS: para filtros e tabela dinâmica) e uma aba por tabela do banco com os nomes originais das colunas (cópia de segurança). No computador: `npx tsx --env-file=.env.local scripts/agendamento/exportar-base.ts` (grava em `dados-locais/`).

## Mensagem para o fornecedor (26/11/2026)

- No detalhe do agendamento (abre logo depois de criar), a seção **Mensagem para o fornecedor** traz o texto pronto com a **data agendada** e a **senha** daquele agendamento, e o botão **Copiar mensagem**. O texto copiado mantém os asteriscos (negrito no WhatsApp); na tela aparecem em negrito. Não aparece em agendamento cancelado.
- Texto: "*Confirmando agendamento para o dia DD/MM/AAAA*, segue senha NNNNN para ser apresentada no ato da entrega da NF." / "Lembrando que nosso horário de recebimento é de *07 as 13hs* por ordem de chegada." / "*Motorista e ajudantes precisam estar de calça comprida e bota.*"

## Atualização automática só com a aba visível e no horário (02/12/2026)

- Ao vivo (a cada 1 min), Recebimento (a cada 30 s) e a consulta ao WMS (a cada 1 min) só buscam no servidor com a **aba visível** e de **segunda a sexta, das 6h às 19h** (horário de São Paulo; `HORARIO_ATUALIZACAO` em [SincronizacaoWms.tsx](../../src/components/agendamento/SincronizacaoWms.tsx)).
- Motivo: telas esquecidas abertas (à noite, no domingo, em abas escondidas) recarregavam o histórico inteiro a cada minuto e estouraram os limites da Vercel e do Supabase no plano gratuito.
- Fora disso a tela mostra "Atualização automática pausada"; o botão Atualizar continua funcionando. Ao voltar para a aba, o Ao vivo e o WMS atualizam na hora. Fora do horário, o WMS é consultado uma vez ao abrir a tela.

## Carregamento por período (02/12/2026)

Antes, o layout do Agendamento carregava a base inteira (todos os agendamentos desde 12/2024, cerca de 7,4 MB) a cada atualização das telas, e isso estourou os limites da Vercel e do Supabase. Agora cada tela pede ao banco só o período de que precisa. Nada foi apagado: o histórico continua inteiro no banco.

| Tela | O que lê do banco |
|---|---|
| Todas (layout) | de 30 dias atrás (`DIAS_CARREGADOS`) em diante, com todo o futuro; relido só depois de gravar |
| Ao vivo | a cada minuto, só o dia de hoje |
| Recebimento | a cada 30 s, os 7 dias até hoje (e o dia aberto, se for outro) |
| Agenda | 30 dias antes do dia escolhido; visão **Anual** = do dia escolhido até 1 ano para trás; **Toda a base** é um botão pequeno à parte e só ele traz o histórico inteiro |
| Agendamento diário | o dia impresso, se for mais antigo que o carregado |
| Dashboard | só o período escolhido no seletor ("Todo o histórico" lê tudo) |

- Rota: `GET /api/agendamento/lista?de=&ate=` (até 186 dias por chamada, por causa do limite de 4,5 MB de resposta da Vercel; a tela divide em partes de 120 dias) e `?resumo=1` (data mais antiga e dias com agendamento, para as opções do Dashboard).
- A lista da tela junta o que já foi trazido: a atualização de um período troca só aquele período.

## Separar notas (03/12/2026)

Caso da Treinier: duas NFs do mesmo agendamento vieram em caminhões diferentes. É opcional; quem não usa continua com tudo junto.

- **Onde:** no formulário da baixa (Recebimento → Dar baixa / Ver baixa), botão pequeno **Separar notas** ao lado de "Notas fiscais". Só aparece com mais de uma nota.
- **O que faz:** as notas marcadas viram uma **parte** do agendamento (mesma senha, fornecedor e dia), com horários, baixa e situação próprios. A contagem do WMS vai junto com a nota. Com tempo em todas as notas, a previsão é dividida pela soma de cada parte.
- **Nota que não veio:** separe e marque a parte como **Não entregue** na linha dela (depois reagende ou cancele).
- **Senha:** aparece com **P1**, **P2**... na Agenda e no Recebimento.
- **Juntar de novo:** no formulário da baixa de uma parte; as notas voltam ao agendamento original e a parte é apagada (com os horários e a baixa dela).
- **Banco:** coluna `ag_agendamentos.parte_de` (migração 0031). Ações `separarNotas` e `juntarParte` em [acoes.ts](../../src/app/(agendamento)/agendamento/acoes.ts).

## Relatório de movimentação (03/12/2026)

Menu **Movimentação** (Relatório de movimentação) na barra superior do Agendamento (`/agendamento/movimentacao`). Gera o relatório no padrão do "Relatório de Movimentação de Compras" do SIG, com os valores do XML da NF-e. Primeiro dia: 03/12/2026 (`INICIO_MOVIMENTACAO` em `regras.ts`); datas anteriores não existem para o relatório.

- **Tela inicial**: uma linha por nota dos agendamentos do dia (Documento, Emissão, Fornecedor, UF e os valores). A linha fica **cinza** enquanto a carga não foi marcada como recebida no Recebimento e fica normal quando é. Não entregues e canceladas não aparecem. Só dá para marcar (caixa de seleção) as notas **recebidas** com o XML já baixado; as outras mostram o motivo (NF-e ainda não chegou da contabilidade; valores da NF-e chegam na próxima busca do robô, às 9h, 10h30, 12h, 15h, 16h ou 17h; NF-e cancelada), também ao passar o mouse na caixa travada. "No relatório" indica que a NF já está num relatório assinado do dia. **Gerar relatório (N)** leva às marcadas.
- **Gerar**: a folha como vai sair (A4 em paisagem, preto e branco, cabeçalho e colunas do SIG, TOTAL GERAL, várias folhas se passar de 26 linhas). No canto inferior direito, o campo de assinatura: assina com o mouse sobre a linha, abaixo fica "Fiscal" e o nome completo. A opção "Guardar esta assinatura e o nome no meu perfil" deixa a assinatura pronta nos próximos relatórios ("Assinar de novo" troca). **Salvar no histórico** ou **Salvar no histórico e imprimir**. O relatório é gravado congelado (linhas, totais, assinatura e nome), como foi assinado.
- **Histórico**: botão na tela inicial; filtro de data inicial e final (pelo dia do recebimento); **Ver** pré-visualiza, **Imprimir** imprime o relatório gravado e **Apagar** (lixeira, com confirmação, também dentro da pré-visualização) tira do histórico sem volta. Leitor não apaga. As NFs de um relatório apagado voltam a ficar sem a marca "No relatório".
- **Colunas** (mesmo critério do SIG): Valor Total dos Produtos = vProd; Valor ICMS = vICMS; ICMS Não Apro. = 0; ICMS Substituição = vST; Valor IPI = 0 e IPI Não Apro. = vIPI; Frete = vFrete; Outras Despesas = vOutro; Descontos = vDesc; Valor Total = vNF; Vend. = 0. UF é a do emitente. O código de fornecedor do SIG (ex.: "003.571 -") não está no XML e não aparece.
- **Baixo consumo**: a tela lê as NF-e só do dia escolhido (3 consultas), de novo só quando entra ou sai nota no dia ou no botão Atualizar; a situação das cargas vem da agenda já carregada e se atualiza só para o dia a cada 2 min (aba visível, horário de atualização). O histórico lista só o resumo; o relatório completo é lido ao abrir (e fica em cache no navegador por 1 hora).
- **Quem assina** (04/12/2026): só o administrador do Agendamento e o perfil **Operador + Fiscal** (aba Usuários; guardado como operador + `perfis.fiscal_agendamento`, migração 0033). Os mesmos apagam do histórico. Operador comum e leitor só veem a tela e o histórico. Ao clicar em Salvar, abre um pop-up com o usuário já preenchido pedindo a **senha**; o servidor confere a senha num acesso à parte (não mexe na sessão do navegador, não grava nem registra a senha) e só então grava. Senha errada mantém o pop-up aberto.
- **Banco** (migração 0032): `ag_nfe` ganhou `emitente_uf`, `icms`, `icms_st`, `ipi` e `outras` (preenchidos pelo robô de NF-e no mesmo download do XML que traz os itens: não há chamada a mais à API; NF-e baixadas antes de 03/12 sem esses campos são baixadas de novo uma vez, sem esconder os itens); `ag_assinaturas` (assinatura salva por usuário, só pelo servidor); `ag_relatorios_movimentacao` (histórico).

## Ver NFs no Ao vivo (04/12/2026)

Cada cartão do Ao vivo tem, no canto inferior direito, o botão pequeno **Ver NFs** (só quando a entrega tem NF que abre os itens, a partir de 30/11/2026). Ele abre a Agenda no dia da entrega, com o agendamento marcado e os itens de todas as NFs dele abertos de uma vez, logo abaixo da última linha da entrega (`/agendamento?agendamento=<id>&nfs=1`; o pedido sai da URL depois de aberto). Clicar no resto do cartão continua levando ao Recebimento.

## Devoluções de item (04/12/2026)

> **Desde 10/12/2026** o Avaliado e o Liberado são marcados no sistema **Fiscal** ([docs/fiscal/TELAS.md](../fiscal/TELAS.md)). Aqui a tela mostra duas tabelas: em cima as enviadas que aguardam liberação (sem filtro de data), embaixo as liberadas no período; as marcas só aparecem. O Relatório de movimentação também passou para o Fiscal; no Agendamento ficou só o histórico, com os dias até ontem que aguardam relatório.

- **No Recebimento:** abra os itens da NF (clique no número da NF na linha). Quem não é leitor vê o botão **Devolução de Item**. Ele liga caixas de seleção nos itens (com "marcar todos"). Marque um ou mais itens e clique em **Enviar**. Cancelar sai do modo de escolha. O botão aparece só no Recebimento, não na Agenda, e não aparece em NF-e cancelada.
- **Aba Devoluções** (`/agendamento/devolucoes`, na barra superior do Agendamento). Vindo do Recebimento, abre um pop-up com os itens escolhidos na coluna **Itens**, com o código e a quantidade da nota como referência. Faltam **Quantidade**, **Unidade** e **Motivo**, todos obrigatórios. A unidade já vem com a da nota e pode ser trocada. A data da devolução vem com o dia de hoje. Clique em **Salvar**. Fechar ou recarregar a página não reabre o pop-up: o endereço é limpo.
- **Lista:** uma linha por item, com data da devolução, NF, fornecedor, item, quantidade, unidade e motivo. Os itens da mesma devolução ficam juntos. Há filtro de data inicial e final, pela data da devolução; o padrão são os últimos 30 dias. **Ver PDF** abre o documento na tela, e **Imprimir** permite "Salvar como PDF". A lixeira, com confirmação, apaga a devolução. **Acesso** (04/12/2026, migração 0036): só operador e administrador do Agendamento; para o leitor a aba não aparece, a página volta para a Agenda e o banco não entrega as devoluções.
- **Avaliado e Liberado** (Avaliado: 04/12/2026, migração 0037, antes chamada "Analisada"; Liberado: 07/12/2026, migração 0039):
  - **Onde:** duas caixas de seleção na extrema direita da primeira linha de cada devolução.
  - **Quem marca:** só o **administrador do Agendamento** ou o **Operador + Fiscal** marca e desmarca. Para os outros, as caixas aparecem travadas e mostram o que já foi marcado.
  - **Ordem:** Liberado só pode ser marcado depois de Avaliado. Com Liberado marcado, o Avaliado fica travado até Liberado ser desmarcado. O servidor também confere essa ordem.
  - **Ao passar o mouse:** aparecem quem marcou e quando.
  - **Gravação:** feita pelo servidor (`PATCH /api/agendamento/devolucoes?id=` com `{ analisada }` ou `{ liberada }`), nas colunas `analisada_*` (Avaliado) e `liberada_*` (Liberado) de `ag_devolucoes`.
  - **Aviso de Liberado** (07/12/2026, migração 0040): quando Liberado é marcado, todos os **operadores** ativos do Agendamento recebem um aviso no sino, exceto quem marcou. O aviso traz a NF, o fornecedor, a data da devolução, os itens com quantidade e quem liberou. Desmarcar e marcar de novo gera outro aviso.
- **PDF:** segue o padrão do "Relatório de Entrada de Mercadorias" do SIG, em A4 paisagem, preto e branco.
  - A parte digitada vem do XML da NF-e: fornecedor (CNPJ e razão social), nome fantasia, documento, série, tipo de entrada (natureza), emissão, data da devolução, todos os itens da nota (item, código, descrição, un., CFOP, qtd., unitário e total; os itens devolvidos ficam com fundo cinza), Qtd. Total, Sub-Total, desconto, frete, outras despesas, ICMS, ICMS ST, IPI, Total da Nota e pesos.
  - O texto de observações da NF-e (informações complementares do fornecedor) não sai no PDF (04/12/2026): fica só o rótulo "Observações:".
  - **Descrição curta** (04/12/2026): no texto da devolução, na lista e no pop-up, a descrição do XML sai sem o "rabo" que alguns fornecedores põem no fim, a partir de GTIN ou FSC (certificação, lote, validade), e sem os tracinhos soltos. Ex.: "GUARD EMBA 40X11,5 CX/1000UN (500X2) GTIN LISO - FSC CERT ... - -" vira "GUARD EMBA 40X11,5 CX/1000UN (500X2)". A descrição completa continua gravada e aparece ao passar o mouse. Função `descricaoCurta()` em [lib/agendamento/devolucoes.ts](../../src/lib/agendamento/devolucoes.ts).
  - Abaixo de Observações e Nota Consolidada vem o texto que antes era escrito à mão, um bloco por item: "Devolução {quantidade} {unidade} {item}" / "Motivo: {motivo}".
  - **Do SIG2000** (04/12/2026), consultado ao abrir o PDF: código do fornecedor no SIG (no lugar do CNPJ), código reduzido e descrição do SIG em cada item, **Modo de Cobrança** e **Prazo de Pagto.** (códigos do SIG; BLT aparece como "BLT - BOLETO"). A nota de entrada é achada pela chave da NF-e, e o item pelo número (o mesmo no XML e no SIG). Só a empresa 1 e o almoxarifado AMC.
  - **Estoque hoje** e **Custo hoje (Unitário e Médio)** ficam no lugar de Est. Inicial/Final e Custo Anterior: a API só dá o saldo e o custo do dia, sem histórico. O estoque vem na unidade do SIG, escrita ao lado (ex.: 9.043 PCT); a Qtd. continua na unidade da nota.
  - Se a NF ainda não foi lançada no SIG, ou o SIG não responde, o PDF sai só com o XML e essas colunas ficam em branco; um aviso aparece na tela (não sai na impressão). Acesso ao SIG: [lib/comum/sig2000.ts](../../src/lib/comum/sig2000.ts), hoje pelo servidor MCP (`SIG2000_MCP_URL`); a troca pela API REST muda só esse arquivo.
- **Banco** (migração 0035): `ag_devolucoes` (data, chave da NF-e, agendamento e quem registrou) e `ag_devolucoes_itens` (item da NF-e, código, descrição, quantidade, unidade, motivo). O código e a descrição são gravados a partir da NF-e no banco, não do que veio da tela. A leitura é feita com a sessão do usuário (RLS do Agendamento). A gravação é feita só pelo servidor, para operador e administrador. Rota: [api/agendamento/devolucoes/route.ts](../../src/app/api/agendamento/devolucoes/route.ts).

## Sino de notificações do Agendamento (07/12/2026)

- **Onde:** na barra superior do Agendamento, ao lado do perfil. Aparece para o operador e o administrador.
- **Contador:** o número em vermelho mostra os avisos ainda não lidos. O sino confere se há avisos novos a cada minuto.
- **Painel:** clicar no sino abre os 30 avisos mais recentes. Os não lidos têm fundo amarelo e o selo NOVO.
- **Abrir um aviso:** clicar no título marca o aviso como lido e abre a tela dele. O aviso de devolução liberada abre Devoluções com o dia da devolução dentro do filtro (`?data=`). **Marcar tudo como lido** zera o contador.
- **Banco** (migração 0040): `ag_notificacoes`, com uma linha por pessoa avisada (tipo, título, texto, link, quando, lida em). Cada um lê só os próprios avisos (RLS), e a gravação é feita só pelo servidor. Novos tipos de aviso usam `notificarOperadores()` em [lib/agendamento/notificacoesBanco.ts](../../src/lib/agendamento/notificacoesBanco.ts).
