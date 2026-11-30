-- Agendamento, 30/11/2026: baixa por nota. Agendamento com várias notas mostra os campos da baixa
-- dobrados e numerados (Nota 1, Nota 2...), como na lista do agendamento:
--   valor_nfe:   valor da NF-e desta nota (o valor total do recebimento passa a ser a soma);
--   conferente:  quem conferiu esta nota (o do recebimento passa a ser a lista dos nomes).
alter table ag_notas
  add column valor_nfe numeric(14, 2),
  add column conferente text not null default '';

-- Baixas já lançadas com uma nota só: o valor e o conferente do recebimento são os da nota.
update ag_notas n
   set valor_nfe = r.nfe_valor_total, conferente = coalesce(r.conferente, '')
  from ag_recebimentos r
 where r.agendamento_id = n.agendamento_id
   and (select count(*) from ag_notas x where x.agendamento_id = n.agendamento_id) = 1;
