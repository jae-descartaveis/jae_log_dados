-- Agendamento, 27/11/2026: acompanhamento da contagem pelo próprio sistema.
--
-- Caso da ANIN (NF 319, 8.000 volumes de um item só): a conferência começou 09:07, ficou horas em andamento
-- (parcial) e, ao ser salva, o WMS deu o fim como 09:07 (o horário do primeiro salvamento). Como a
-- sincronização vê a nota a cada minuto (telas abertas) ou 10 min (robô), o sistema sabe que ela ainda estava
-- em andamento depois disso:
--   wms_andamento_em: última vez que a sincronização viu a nota iniciada e ainda não concluída;
--   hora_fim_wms:     o fim que o WMS informou (guardado para conferência quando o sistema corrige).
-- Se o fim do WMS for anterior a wms_andamento_em, o fim da contagem passa a ser o horário em que a
-- sincronização viu a conferência concluída pela primeira vez (precisão: o intervalo entre as consultas).
alter table ag_notas
  add column wms_andamento_em timestamptz,
  add column hora_fim_wms text not null default '';

-- ANIN, 27/11: estava em andamento até a sincronização das 12:13 (wms_em), quando apareceu concluída com 09:07.
update ag_notas
   set hora_fim_wms = '09:07', hora_fim_contagem = '12:13'
 where nf_numero = '319'
   and hora_inicio_contagem = '09:07'
   and hora_fim_contagem = '09:07'
   and agendamento_id in (select id from ag_agendamentos where data_agenda = '2026-11-27');

update ag_recebimentos r
   set hora_fim_contagem = '12:13'
  from ag_agendamentos a
 where a.id = r.agendamento_id
   and a.data_agenda = '2026-11-27'
   and r.hora_fim_contagem = '09:07'
   and exists (select 1 from ag_notas n where n.agendamento_id = a.id and n.nf_numero = '319' and n.hora_fim_contagem = '12:13');
