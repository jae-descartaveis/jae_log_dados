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

> **Situação atual (09/12/2026):** o `jae-dados` (ref `qnkuinphcjhtnrnjwoxq`, região us-east-1) está na organização **JAE do plano Pro**, da conta da empresa (`corgpzwowthyimxfxuer`), transferido da organização JAE Free original (`lgplrpwzwmnsruozkbbz`, hoje vazia). O Pro não pausa e tem backup diário. O plano vale **por organização**: projeto em outra organização não herda o Pro, e cada projeto a mais na organização Pro custa o servidor à parte (o crédito incluído cobre um). Endereço e chaves não mudaram com a transferência.

## 2. Copiar as chaves para o projeto

São **3 valores** do painel do Supabase que vão para **um arquivo do projeto**, o `.env.local`. Esse arquivo **já existe** na pasta do projeto, com os campos vazios esperando os valores.

### 2.1 Abrir o arquivo no VS Code

1. No VS Code, abra o **Explorer** (ícone de folhas no topo da barra lateral esquerda, ou `Ctrl+Shift+E`).
2. Na lista de arquivos da pasta `dashboard mod`, clique em **`.env.local`**. Ele aparece entre os primeiros, porque começa com ponto.
3. O arquivo abre assim:

```
# 1) Project URL  (ex.: https://abcdefghijklmnopqrst.supabase.co)
NEXT_PUBLIC_SUPABASE_URL=

# 2) Publishable key  (começa com sb_publishable_)
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=

# 3) Secret key  (começa com sb_secret_)
SUPABASE_SECRET_KEY=
```

Cada valor vai **logo depois do `=`**, na mesma linha, sem aspas e sem espaços.

### 2.2 Valor 1: Project URL

1. No painel do Supabase, menu lateral **Settings → General** (seção CONFIGURATION).
2. Copie o **Project ID**: um código de 20 letras, como `abcdefghijklmnopqrst`.
3. No `.env.local`, monte a URL assim:
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://abcdefghijklmnopqrst.supabase.co
   ```
   (troque `abcdefghijklmnopqrst` pelo seu Project ID).
4. **Guarde esse Project ID**: ele é o *project ref* que o passo 4 pede.

> Outro caminho: **Integrations → Data API** mostra a *Project URL* já pronta, com botão de copiar.

### 2.3 Valor 2: Publishable key

1. **Settings → API Keys**, bloco **Publishable key**, linha `default`.
2. Clique no **ícone de copiar** (os dois quadradinhos sobrepostos, ao lado do texto `sb_publishable_...`).
3. Cole depois do `=`:
   ```
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxxxxxxx...
   ```

### 2.4 Valor 3: Secret key

1. Mesma tela, bloco **Secret keys**, linha `default`.
2. Clique no **ícone de copiar** (dois quadradinhos). Não precisa clicar no olho: o botão de copiar já copia a chave inteira, mesmo com ela escondida.
3. Cole depois do `=`:
   ```
   SUPABASE_SECRET_KEY=sb_secret_xxxxxxxx...
   ```

> A secret key dá **acesso total ao banco**. Ela só pode existir nesse arquivo: nunca no chat, em e-mail, no WhatsApp ou num print. Se ela vazar, apague a chave em *API Keys → ⋮ → Delete* e gere outra em *New secret key*.

### 2.5 Salvar

1. `Ctrl+S`.
2. Confira: as 3 linhas preenchidas, nenhuma com espaço antes ou depois do `=`, e nenhuma aspa. Um espaço depois do `=` faz a variável ser lida como vazia.

Não use os *legacy API keys* (aviso no topo da tela): eles serão desativados no início de 2027.

## 3. Configurar o login

Em **Authentication**:

1. **Sign In / Providers → Email:** habilitado.
2. **Desative "Allow new users to sign up".** Só o admin cria usuários; ninguém se cadastra sozinho.
3. **Desative "Confirm email"** (usuários criados pelo admin já entram confirmados).
4. **URL Configuration → Site URL:** `http://localhost:3000` (quando publicarmos na Vercel, trocamos pela URL final).

## 4. Ligar o terminal ao projeto (Supabase CLI)

É isso que permite ao Claude aplicar as migrações do banco sem você copiar SQL na mão.

### 4.1 Abrir o terminal

1. No VS Code, menu **Terminal → New Terminal** (ou `` Ctrl+` ``, a tecla da crase, ao lado do 1). Um painel abre na parte de baixo da tela, já na pasta do projeto (`...\Desktop\dashboard mod>`).
2. Confira se o Node aparece: digite `node -v` e aperte Enter. Deve mostrar `v26...`.
   - Se aparecer *"node não é reconhecido"*: feche o VS Code inteiro e abra de novo (o Node foi instalado depois que ele abriu).

### 4.2 Rodar os comandos (um de cada vez, Enter depois de cada)

| # | Comando | O que acontece / o que responder |
|---|---|---|
| 1 | `npx supabase login` | Se perguntar *"Ok to proceed? (y)"*, digite `y`. Abre o navegador: clique em **Authorize**. Volte ao terminal: deve aparecer *"You are now logged in"*. |
| 2 | `npx supabase init` | Cria `supabase/config.toml`. Na CLI 3.x não faz perguntas. |
| 3 | `npx supabase link --project-ref SEU-PROJECT-ID` | Troque `SEU-PROJECT-ID` pelo Project ID do passo 2.2. Deve terminar com *"Finished supabase link"*. Se pedir a senha do banco, nada aparece na tela ao digitar, e é normal. |
| 4 | `npx supabase db push --remote` | **O `--remote` é obrigatório**: sem ele, a CLI 3.x tenta um banco local e dá erro `ECONNREFUSED 127.0.0.1:54322`. Confirme com `Y`. Deve terminar com *"Finished supabase db push"*. |

**Erros comuns:**
- *"npx.ps1 não pode ser carregado porque a execução de scripts foi desabilitada"*: troque `npx` por **`npx.cmd`** nos comandos (ex.: `npx.cmd supabase login`).
- *"password authentication failed"* no passo 3: senha do banco errada. Para redefinir: **Settings → Database → Reset database password**.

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
