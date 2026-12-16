// O formulário e a fila de comparecimentos devem usar a mesma classificação.
// Nunca copie para o GA4 texto livre do link, IDs de anúncio ou dados da reserva.
const campaignFamilies = {
  google_ads: /^sf_(?:beira_mar|frutos_mar)_20\d{2}(?:0[1-9]|1[0-2])$/,
  meta_ads: /^sf_criativos_(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\d{2}$/,
  chatgpt_ads: /^sf_(?:ce_controle|br_viagem)(?:_20\d{2}(?:0[1-9]|1[0-2]))?$/,
};

function channel(source, medium) {
  const paid = ['paid', 'cpc', 'ppc', 'paid_social', 'paid_search'].includes(medium);
  switch (source) {
    case 'google': return paid ? 'google_ads' : 'google';
    case 'google_maps': return 'google_maps';
    case 'ig':
    case 'instagram': return paid ? 'meta_ads' : 'instagram';
    case 'fb':
    case 'facebook': return paid ? 'meta_ads' : 'facebook';
    case 'meta': return paid ? 'meta_ads' : 'other';
    case 'chatgpt': return paid ? 'chatgpt_ads' : 'chatgpt';
    case '': return 'unknown';
    default: return 'other';
  }
}

export function bookingDimensions(booking = {}) {
  const clean = (value) => typeof value === 'string' ? value.trim().toLowerCase() : '';
  const origin = booking.source === 'admin' ? 'staff'
    : channel(clean(booking.utm_source), clean(booking.utm_medium));
  const campaign = clean(booking.utm_campaign);
  if (campaignFamilies[origin]?.test(campaign)) {
    return { sf_booking_channel: origin, sf_booking_campaign: campaign };
  }
  return { sf_booking_channel: origin };
}
