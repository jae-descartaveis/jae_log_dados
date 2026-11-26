-- Agendamento, 26/11/2026: equipe padrão, extras e horário de almoço dos conferentes (editáveis nos Parâmetros).
--
-- padrao: aparece sempre na equipe do dia no Recebimento (e nos números dela). Os demais são EXTRAS: só
--   entram na equipe do dia quando alguém os adiciona (linha em ag_equipe_dia) ou quando o WMS mostra
--   que estão conferindo.
-- almoco_inicio / almoco_fim ('HH:MM', vazio = sem horário): durante o almoço o conferente aparece como
--   Ocupado · Almoçando (calculado na tela, nada é gravado).
alter table ag_conferentes
  add column padrao boolean not null default true,
  add column almoco_inicio text not null default '',
  add column almoco_fim text not null default '';

update ag_conferentes set padrao = false where nome in ('Luis Claudio', 'Silas', 'Wanderson');
