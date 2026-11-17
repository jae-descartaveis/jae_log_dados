# Relatórios em PDF — proposta de fluxo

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
