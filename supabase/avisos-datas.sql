-- Sir Fisher Praia — avisos-datas.sql
-- Mensagens por data na reserva comum (restaurant_settings.special_date_notices).
-- Quando o cliente escolhe a data, reservations.js mostra a mensagem no lugar
-- dos horários. Quem recusa a reserva é blocked_dates; aqui vai só o texto.
--
-- 1º e 2/01/2027: a casa abre e atende só por ordem de chegada, por decisão do
-- proprietário em 25/12/2026. As duas datas já estavam em blocked_dates; sem o
-- aviso, a página dizia "Nenhum horário disponível".
-- A página lê um texto só para os dois idiomas, por isso ele é bilíngue.
--
-- Idempotente: troca apenas as datas de "novos" e preserva as demais, como a
-- do Réveillon (reveillon-integration.sql). Data passada não aparece mais no
-- calendário, então o aviso não precisa ser retirado.

with novos(data, mensagem) as (
  values
    ('2027-01-01', 'Em 1º de janeiro, a casa abre das 9h às 23h e atende por ordem de chegada, sem reservas. On 1 January we are open from 9 am to 11 pm, walk-ins only.'),
    ('2027-01-02', 'Em 2 de janeiro, a casa abre das 9h às 23h e atende por ordem de chegada, sem reservas. On 2 January we are open from 9 am to 11 pm, walk-ins only.')
)
update public.restaurant_settings as s
set value = coalesce((
      select jsonb_agg(aviso order by aviso->>'date')
      from jsonb_array_elements(s.value) as aviso
      where aviso->>'date' not in (select data from novos)
    ), '[]'::jsonb)
    || (select jsonb_agg(jsonb_build_object('date', data, 'message', mensagem) order by data) from novos)
where s.key = 'special_date_notices'
returning s.key, s.value;
