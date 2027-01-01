import { publicEdition, pastEditions } from './reveillonEditions.js';

const requested = new URLSearchParams(location.search).get('evento');
const edition = publicEdition();
const archive = document.querySelector('#rv-archive');

// Um link antigo com slug nunca abre a venda de outra edição.
if (edition && (!requested || requested === edition.slug)) {
  const { saleMarkup } = await import('./reveillonSale.js');
  const sale = document.createElement('div');
  sale.id = 'rv-sale';
  sale.innerHTML = saleMarkup;
  archive.hidden = true;
  archive.after(sale);
  try {
    await import('./reveillon.js?v=20270101');
  } catch {
    sale.remove();
    archive.hidden = false;
    document.querySelector('#edition-name').textContent = edition.name;
    document.querySelector('#archive-title').textContent = 'Não foi possível carregar as mesas';
    document.querySelector('#archive-message').textContent = 'Atualize a página ou fale com a gente pelo WhatsApp.';
  }
} else {
  const past = pastEditions();
  const previous = past.find((item) => item.slug === requested) || past[0];
  if (previous) document.querySelector('#edition-name').textContent = previous.name;
}
