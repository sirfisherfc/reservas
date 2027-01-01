// Cada edição confirmada ganha um registro próprio. Conserve as anteriores.
// O slug vincula mapa, portaria, resumo e exportações à mesma edição no portal.
// Sem mapFrom a equipe pode configurar a festa sem divulgar o mapa ao público.
export const editions = [
  {
    slug: 'reveillon-2027', name: 'Réveillon 2027', date: '2026-12-31',
    mapFrom: '2026-10-01T00:00:00-03:00', endsAt: '2027-01-01T02:00:00-03:00',
  },
];

export function isArchived(edition, now = Date.now()) {
  return !(Date.parse(edition?.endsAt) > now);
}

export function currentEdition(now = Date.now()) {
  return editions.find((edition) => !isArchived(edition, now));
}

export function publicEdition(now = Date.now()) {
  const event = currentEdition(now);
  return Date.parse(event?.mapFrom) <= now ? event : null;
}

export function pastEditions(now = Date.now()) {
  return editions.filter((edition) => isArchived(edition, now)).reverse();
}
