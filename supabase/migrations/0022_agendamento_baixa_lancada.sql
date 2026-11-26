-- Agendamento, 26/11/2026: "recebido" (a carga chegou) e "baixa lançada" passam a ser coisas separadas.
-- O botão Recebido marca a entrega no dia; a baixa (formulário completo) é feita no dia seguinte e grava
-- baixa_em. Sem baixa_em, a linha continua com "Dar baixa"; com ela, "Ver baixa".
alter table ag_recebimentos add column baixa_em timestamptz;

-- Baixas que já existiam: as importadas do sistema antigo e as lançadas pelo formulário (que tinham
-- conferente ou tipo de recebimento). As criadas só pelo botão Recebido ficam sem baixa_em.
update ag_recebimentos
   set baixa_em = coalesce(data::timestamptz, now())
 where legado_indice is not null or conferente <> '' or tipo_recebimento <> '';
