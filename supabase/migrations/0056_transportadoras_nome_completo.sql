-- Transportadoras: nome completo (razão social) para o cabeçalho de cada bloco do relatório (11/12/2026).
-- Nas linhas continua o nome simplificado (BARRETO, GALDENCIO...). Os nomes ficam só no banco (dados reais
-- não vão para o repositório): preencher com update transportadoras set nome_completo = '...' where nome = '...'.
alter table transportadoras add column nome_completo text;
