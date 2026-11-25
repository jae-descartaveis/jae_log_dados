# Sincronização com Google Sheets — proposta

Status: **etapa 1 (Ao vivo) funcionando desde 18/11/2026** com a planilha Google; etapa 2 (corte das 22h) pendente. Atraso de alguns minutos é aceitável.

## Objetivo
Quando o monitoramento edita a planilha, o dado entra no banco e o dashboard se atualiza sozinho, passando pela mesma **porta única de importação**.

## Como detectar a mudança

| Forma | Como funciona | Atraso | Mexe na planilha deles? |
|---|---|---|---|
| A. Consulta periódica | O sistema lê a planilha a cada 1–5 min e compara com o banco | 1–5 min | Não |
| B. Aviso da planilha (Apps Script `onChange`) | Script na planilha avisa o sistema a cada edição | Segundos | Sim: instalar o script uma vez |
| C. Aviso do Google Drive (`files.watch`) | O Drive avisa que o arquivo mudou; o canal expira e precisa ser renovado | Segundos a 1 min | Não |

Recomendação inicial: **B + A** (aviso para tempo real + consulta a cada 5 min como rede de segurança). Sem permissão para script: **C + A**. Como o atraso é aceitável, **só A** já resolve a primeira versão.
Descartado: "publicar na web como CSV" (deixa os dados públicos).

O aviso nunca carrega dados, só "mudou": o sistema sempre busca a aba inteira e compara (aviso falso ou repetido não estraga nada).

## Fluxo
```
Planilha Google ──(aviso ou consulta)──► sistema lê a aba (conta de serviço, só leitura)
        ► mesma porta de importação (parser, normalização, regras)
        ► compara com o banco e grava SÓ o que mudou (REGRAS §8, decisão 9)
        ► Supabase Realtime ► dashboards abertos se atualizam ("atualizado há 12 s")
```
- Cadastro em `fontes_google` (já existe no banco): link, aba, tipo de dado, mapeamento de colunas, estado da última sincronização.
- Só registra em `importacoes` quando houver diferença (o histórico não polui).

## Onde roda (precisa estar ligado 24 h)
- Recomendado: **Supabase Edge Functions + pg_cron** (agendamento por minuto dentro do Supabase).
- Alternativa: Vercel (no plano gratuito o cron roda só 1x por dia).

## Decisões em aberto
1. Quais planilhas e o que cada uma registra.
2. Quem edita e quando (ao longo do dia / no fim).
3. O monitoramento permite instalar script na planilha?
4. Planilha × `.xlsx` do mesmo dia: (a) planilha = **provisório** durante o dia, `.xlsx` = **oficial** no fechamento (recomendado); ou (b) vale o último que chegou.
5. Linha apagada na planilha: marcar como removida (recomendado, mantém rastro) ou ignorar.
6. Quando colocar o sistema no ar 24 h (Vercel ou Supabase).

## Fases
1. Levantar planilhas e liberar acesso (conta de serviço com permissão de leitor).
2. Botão "Sincronizar agora" para uma planilha (validar o mapeamento).
3. Consulta automática a cada 5 min.
4. Aviso em tempo real + dashboard atualizando sozinho.

## Decisões de 18/11/2026

- A planilha Google é a **"diária"**: uma aba por dia, nomeada `DD-MM-AAAA` (mesmo formato já aceito pela importação).
- **Etapa 1 — botão Ao vivo:** o servidor lê a aba do dia **na hora** (conta de serviço, só leitura) e mostra um painel do dia que se atualiza a cada 1–2 min. **Nada é gravado no banco.** Funciona sem o sistema estar no ar 24 h.
- **Etapa 2 — corte das 22h:** às 22h o dia é gravado a partir da planilha Google como **provisório**. Na manhã seguinte, a importação do **dashboard Excel** (oficial) reconcilia: grava só as diferenças (relatório com antes/depois) e acrescenta o que só o Excel tem (placa, recebido por, base de devoluções). Exige agendamento diário: Vercel (plano gratuito permite 1 tarefa agendada por dia) ou disparo manual.
- Passo a passo da conta de serviço: [GOOGLE_SHEETS.md](GOOGLE_SHEETS.md).


## Atualização de 18/11/2026

- Ao vivo atualiza a cada **5 minutos**.
- Corte das 22h feito com **GitHub Actions** (não precisa da Vercel): [CORTE_22H.md](CORTE_22H.md).
- Planilha Google e dashboard Excel têm a **mesma prioridade** (REGRAS, regra 46).