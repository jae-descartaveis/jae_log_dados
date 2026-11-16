# Conectando o Supabase

Passo a passo para criar o banco e o login do JAE Dados. Leva uns 20 minutos.
Ao final, **você** controla a conta, as chaves e os usuários, e o Claude consegue aplicar mudanças no banco pelo terminal, sempre a partir dos arquivos versionados em `supabase/migrations/`.

> **Regra de ouro:** nenhuma chave ou senha é colada no chat nem commitada. Elas ficam só no arquivo `.env.local` (ignorado pelo git) e no seu gerenciador de senhas.

---

## 1. Criar a conta e o projeto

1. Acesse **supabase.com** → *Start your project* → entre com a conta do **GitHub** (`igortoste`).
2. Crie uma **Organization** (ex.: `JAE`). Plano **Free** para começar.
3. **New project**:
   - **Name:** `jae-dados`
   - **Database password:** clique em *Generate a password* e **salve no gerenciador de senhas**. Vai ser pedida no passo 4.
   - **Region:** `South America (São Paulo)`. Deixa os dados no Brasil (LGPD) e com menor latência.
4. Aguarde 1–2 minutos até o projeto ficar pronto.

> No plano Free, o projeto **pausa após 7 dias sem uso** (é só reativar no painel). Para produção, o plano Pro remove isso e inclui backup diário.

## 2. Copiar as chaves para o projeto

1. No painel: **Project Settings → API Keys**.
2. Na pasta do projeto, copie o arquivo `.env.example` para **`.env.local`** e preencha:

| Variável | Onde achar |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | *Project Settings → Data API → Project URL* (`https://xxxx.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | *API Keys → Publishable key* (`sb_publishable_...`). Na aba *Legacy*, equivale à `anon`. |
| `SUPABASE_SECRET_KEY` | *API Keys → Secret keys* (`sb_secret_...`). Na aba *Legacy*, equivale à `service_role`. **Nunca expor.** |

3. Anote também o **Project ref**: o código de 20 letras na URL do painel (`supabase.com/dashboard/project/<ref>`).

## 3. Configurar o login

Em **Authentication**:

1. **Sign In / Providers → Email:** habilitado.
2. **Desative "Allow new users to sign up".** Só o admin cria usuários; ninguém se cadastra sozinho.
3. **Desative "Confirm email"** (usuários criados pelo admin já entram confirmados).
4. **URL Configuration → Site URL:** `http://localhost:3000` (quando publicarmos na Vercel, trocamos pela URL final).

## 4. Ligar o terminal ao projeto (Supabase CLI)

É isso que permite ao Claude aplicar as migrações do banco sem você copiar SQL na mão. No terminal do VS Code, na pasta do projeto:

```bash
npx supabase login            # abre o navegador para autorizar; o token fica salvo neste computador
npx supabase init             # cria supabase/config.toml (se perguntar sobre VS Code/Deno, responda N)
npx supabase link --project-ref <seu-project-ref>   # pede a senha do banco do passo 1
npx supabase db push          # cria as tabelas e permissões de supabase/migrations/
```

Se o `db push` terminar sem erro, abra **Table Editor** no painel: devem aparecer `entregas`, `devolucoes`, `motivos`, `perfis`, `importacoes`, `rotas_alias` e `fontes_google`.

## 5. Criar o primeiro usuário (admin)

1. **Authentication → Users → Add user → Create new user**: seu e-mail e uma senha. Marque *Auto Confirm User*.
2. Copie o **UID** do usuário criado.
3. **SQL Editor → New query**:

```sql
insert into perfis (id, nome, papel) values ('<UID copiado>', 'Igor', 'admin');
```

Os próximos usuários (operadores e leitores) vão ser criados pela tela **Admin** do sistema, quando ela existir.

## 6. Avisar o Claude

Mande no chat apenas: **"Supabase pronto"**. Sem chaves.
A partir daí, o Claude:
- lê o `.env.local` localmente (sem exibir o conteúdo);
- troca o "modo local" pela leitura do banco;
- implementa o login, a importação de planilhas com gravação no banco e a gestão de usuários;
- cria novas migrações em `supabase/migrations/` e aplica com `npx supabase db push`, sempre com commit no git.

**Decisões que continuam com você:** quem tem acesso e com qual papel; regras de negócio (a checklist em `O_QUE_TEMOS_PARA_HOJE.md`); upgrade de plano; e qualquer operação destrutiva no banco (apagar dados, resetar tabelas), que o Claude sempre pergunta antes.
