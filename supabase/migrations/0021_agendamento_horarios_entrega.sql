-- Agendamento, 26/11/2026: os 5 horários da baixa e a situação "Não entregue".
--
-- 1) Horários do recebimento: chegada, entrada para descarga, início da contagem, fim da contagem e saída.
--    Início e fim da contagem vão passar a vir do WMS (a definir). As colunas antigas (hora_entrada,
--    hora_inicio_descarga, hora_fim_descarga) ficam só como histórico e deixam de ser gravadas; o conteúdo
--    delas é copiado para as novas: entrada da NF-e -> chegada, início da descarga -> entrada para descarga,
--    fim da descarga -> saída (o sistema antigo não tinha contagem).
alter table ag_recebimentos
  add column hora_chegada          text not null default '',
  add column hora_entrada_descarga text not null default '',
  add column hora_inicio_contagem  text not null default '',
  add column hora_fim_contagem     text not null default '',
  add column hora_saida            text not null default '';

update ag_recebimentos
   set hora_chegada = hora_entrada,
       hora_entrada_descarga = hora_inicio_descarga,
       hora_saida = hora_fim_descarga;

-- 2) Entregue ou não entregue: carga que não veio fica "nao_entregue" até ser reagendada (volta a 'agendado'
--    com nova data) ou cancelada.
alter table ag_agendamentos drop constraint if exists ag_agendamentos_estado_check;
alter table ag_agendamentos add constraint ag_agendamentos_estado_check check (estado in ('agendado', 'recebido', 'nao_entregue', 'cancelado'));
