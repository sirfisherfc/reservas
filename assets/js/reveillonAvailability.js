// Consulta pública usada no mapa do Réveillon e no aviso da reserva comum.
import { supabase } from './supabaseClient.js';

export async function fetchReveillon(slug) {
  const { data, error } = await supabase.rpc('rv_public_event', { p_slug: slug });
  if (error || !data?.event || !Array.isArray(data.tables) || !Array.isArray(data.types)) return null;

  // O RPC apresenta bloqueios como reservas. Antes de anunciar esgotamento,
  // confira o estado público do Realtime, apenas das mesas ativas do mapa.
  // A ausência de confirmação mantém a faixa oculta e o mapa disponível.
  const active = data.tables.filter((tb) => tb.state !== 'bloqueada');
  let soldOut = false;
  if (active.length && active.every((tb) => tb.state === 'reservada')) {
    try {
      const result = await supabase.from('rv_table_state').select('table_id,state').eq('event_id', data.event.id);
      if (!result.error && result.data) {
        const states = new Map(result.data.map((row) => [row.table_id, row.state]));
        const offered = active.map((tb) => states.get(tb.id)).filter((state) => state !== 'bloqueada');
        soldOut = offered.length > 0 && offered.every((state) => state === 'reservada');
      }
    } catch { /* Uma atualização posterior pode confirmar a lotação. */ }
  }
  return { ...data, soldOut };
}
