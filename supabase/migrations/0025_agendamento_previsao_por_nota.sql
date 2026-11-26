-- Agendamento, 26/11/2026: tempo para descarregar POR NOTA. Com mais de uma nota no agendamento, cada uma
-- tem o seu tempo e a previsão do agendamento (ag_agendamentos.previsao_min) passa a ser a soma deles,
-- que é o que entra no tempo previsto do portão e do dia. Com uma nota só, o tempo da nota = previsão.
alter table ag_notas add column previsao_min int;

-- Agendamentos que já existem com uma nota só: a nota fica com a previsão do agendamento.
update ag_notas n
   set previsao_min = a.previsao_min
  from ag_agendamentos a
 where a.id = n.agendamento_id
   and a.previsao_min is not null
   and (select count(*) from ag_notas x where x.agendamento_id = a.id) = 1;
