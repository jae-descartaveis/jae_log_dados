# Compras: estrutura do módulo

Criado em 04/12/2026 como terceiro sistema do portal (ao lado de Monitoramento e Agendamento).

## O que já existe

| Item | Onde |
|---|---|
| Capa na tela Sistemas | `public/sistemas/compras.webp` |
| Acesso por usuário (Leitor, Operador, Administrador ou sem acesso) | coluna `perfis.papel_compras` e função `papel_compras_atual()` (migração 0034); definido na tela Usuários |
| Usuário logado no Compras | `usuarioCompras()` em `src/lib/supabase/servidor.ts` |
| Tela inicial (`/compras`) | `src/app/(compras)/compras/page.tsx` |
| Menu do módulo | `src/components/comum/Topo.tsx` (área `compras`) |

## Padrão para os próximos arquivos

Telas em `src/app/(compras)/compras/`, APIs em `src/app/api/compras/`, componentes em `src/components/compras/`,
regras em `src/lib/compras/`, scripts em `scripts/compras/`, documentação em `docs/compras/`.
Tabelas novas com prefixo `cp_` e RLS por `papel_compras_atual()`.

## A definir

Telas, fluxos e fontes de dados do módulo (a estruturar com o usuário).
