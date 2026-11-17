# O que temos para hoje

Checklist viva do projeto. Quando um item é resolvido (por resposta do usuário ou por entrega), ele **sai da lista** e vai para "Concluídos recentemente".

## Aguardando você

| # | Item | Bloqueia |
|---|---|---|
| 30 | **Sábado ou domingo?** Você disse "feriados e **sábados** fora da operação", mas antes pediu a semana como seg a sáb (16Nov - 21Nov). O dia fora é o **domingo**? | Eixo semanal/mensal |
| 31 | **Quais feriados?** Só nacionais, ou também estaduais (RJ) e municipais (Rio e cidades das rotas)? | Calendário de operação |
| 32 | **Prefixo `MOT.`** (ex.: `MOT. LUIS CLAUDIO`): é motorista próprio da JAE? | Separar próprio × agregado |
| 33 | **Planilhas Google: respostas para desenhar a sincronização** (ver perguntas na conversa de 17/11 e no item 16). | Módulo de sincronização |
| 20 | **Fechar o cadastro aberto no Supabase** (passo 3 do [SUPABASE.md](SUPABASE.md)): *Authentication → Sign In / Providers*, desligar "Allow new users to sign up" e "Confirm email"; *URL Configuration → Site URL* = `http://localhost:3000`. | Segurança |
| 3 | **Solicitar ao pessoal do monitoramento acesso às planilhas Google** e levantar links, abas e o que cada uma contém. | Módulo de sincronização |
| 3b | **Buscar com o pessoal do monitoramento os dashboards diários anteriores**, para carregar o histórico. | Gráficos de evolução, visões semanal e mensal |
| 18 | **Relatório PDF: validar os padrões da versão 1** ([RELATORIOS_PDF.md §6](RELATORIOS_PDF.md#6-decisões-pendentes-com-você)). | Ajustes do PDF |

## Contas a criar

| # | Item |
|---|---|
| 9 | Conta na **Vercel** ligada ao GitHub (hospedagem). Necessária para a sincronização em tempo real (o sistema precisa estar no ar 24h). |
| 10 | **Conta de serviço Google** (leitura das planilhas). Depende do item 3. |

## Para você conferir

| # | Item |
|---|---|
| 17 | **Entrar no sistema e navegar** (`npm run dev` → http://localhost:3000): dashboard e a tela **Importar planilha**. |
| 28 | **Validar a aba Resumo (2ª rodada, 17/11)**: KPIs Reentregas e Cancelamentos; Eficiência e Pedidos por rota (ordenar, "Ver todos"); Retornos por motivo "ID - significado"; filtros múltiplos + Motorista; semana "16Nov - 21Nov"; linhas contínuas/tracejadas; Pedidos por dia. |
| 26 | **Validar a versão 1 do relatório PDF** (botão **Gerar PDF** no dashboard). |
| 27 | **Validar a tela de Usuários** e **Minha conta**. |

## Próximos passos de desenvolvimento

| # | Item | Depende de |
|---|---|---|
| 29 | **Aplicar as decisões de 17/11** ([REGRAS §8](REGRAS_DE_NEGOCIO.md#8-decisões-de-17112026)): devolução volta à chave data + NF (NF repetida com outro motivo = erro de digitação, com aviso); motivo duplicado 29 → o segundo vira 30; "APOIO X" = rota X; transportadora (parênteses) e agregado (AG./AGR.) em campos próprios, nome com parênteses nos filtros; rota das devoluções cruzando com a das operações; reimportação grava só o que mudou; alerta "maior volume de IDs" = motivo que mais se repetiu; calendário sem dias fora da operação (exceto quando houver dado no dia). | 30, 31 para o calendário |
| 23 | Tela **Histórico de importações** (quem importou o quê, avisos de cada carga). | — |
| 25 | **Filtro de erros de digitação** permanente + painel de revisão das correções. | 29 |
| 16 | **Sincronização com Google Sheets** (proposta na conversa de 17/11; registrar em `docs/SINCRONIZACAO_GOOGLE.md` após as respostas). | 3, 9, 10, 33 |
| 15 | Relatório PDF **fase 2**: ajustes da validação, modelos salvos, geração na Vercel. | 18, 26 |
| 15b | Exportação em Excel (CSV de operações já existe). | — |
| 19 | Carga do histórico de dashboards anteriores (`npm run importar -- pasta/`). | 3b |

## Concluídos recentemente

- **Decisões de 17/11** registradas em [REGRAS §8](REGRAS_DE_NEGOCIO.md#8-decisões-de-17112026): parênteses = transportadora; AG. = AGR. = agregado; nome de bairro nas devoluções = rota; APOIO X = X; motivo 29 duplicado → 30; uma ocorrência = um motivo (NF 965054 é erro de preenchimento); reimportação absorve só o que mudou; "maior volume de IDs" = motivo mais repetido; feriados fora da operação. Itens 1, 4, 5, 6, 7 e 24 resolvidos (17/11/2026).
- Logo em vetor e manual de marca: **retirados da lista** a pedido do usuário; voltam quando formos tratar identidade visual (17/11/2026).
- **Aba Resumo, 2ª rodada** (17/11/2026).
- **Tela de Usuários** e **Minha conta** (17/11/2026).
- **Relatório PDF v1** com auditoria em `relatorios_gerados` (17/11/2026).
- **Login**, **importação** pela porta única, **13/11 e 16/11 no banco**, dashboard lendo só do banco (16–17/11/2026).
- Semáforo: régua única do PARÂMETRO do Excel, 98% / 95% (16/11/2026).
- Correção automática de datas digitadas errado validada (16/11/2026).
