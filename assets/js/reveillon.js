// Página pública do Réveillon (reveillon.html).
// Tudo o que é preço, prazo, regra ou texto de negócio vem de rv_public_event
// e rv_simulate; o cálculo é sempre do banco (rv_calc_price), nunca daqui.
import { supabase } from './supabaseClient.js';
import { fetchReveillon } from './reveillonAvailability.js?v=20261229b';
import { qs, qsa, maskPhone, setLoading, showToast, debounce, todayISO } from './utils.js?v=20261007';
import { initAttribution, reservationAttribution, initOpenAIAdsPixel } from './attribution.js?v=20261216b';
import {
  esc, money, pct, dateBR, dateTimeBR, timeBR, longDateBR, fillTemplate, eventTextVars,
  bookingMessageVars, waHref, formatPixKey, parseDbError, renderMap, stateLabel, centerMapScroll,
} from './reveillonCommon.js';
import { publicEdition } from './reveillonEditions.js';

const slug = publicEdition()?.slug;

let data = null;            // retorno de rv_public_event
let vars = {};              // marcadores dos textos
let selected = null;        // mesa escolhida
let counts = { adults: 0, children: 0, infants: 0 };
let lastSim = null;
let simSeq = 0;
let justBookedTableId = null;
let measuredSoldOut = false;
let endTimer;
let loadSeq = 0;
let initialized = false;
let realtimePaused = false;

const svg = qs('#rv-map');
const ribbon = qs('#map-sold-out');
const mapToggle = qs('#map-toggle');
const mapRefresh = qs('#map-refresh');
const originalTitle = document.title;
const jsonLd = document.createElement('script');
jsonLd.type = 'application/ld+json';
jsonLd.id = 'event-jsonld';
document.head.appendChild(jsonLd);
const originalTypes = qs('#types-cards').innerHTML;

function setCompact(compact) {
  ribbon.classList.toggle('is-compact', compact);
  const action = compact ? 'Mostrar a faixa no centro' : 'Ver os números das mesas';
  ribbon.setAttribute('aria-label', `Esgotado. ${action}`);
  mapToggle.setAttribute('aria-expanded', String(!compact));
  mapToggle.textContent = action;
}

function showSoldOut(soldOut) {
  // Mantém a escolha do visitante durante as atualizações da mesma lotação.
  if (soldOut && ribbon.hidden) setCompact(false);
  if (!soldOut) ribbon.removeAttribute('aria-label');
  setText('#map-sold-out', soldOut ? 'ESGOTADO' : '');
  ribbon.hidden = mapToggle.hidden = !soldOut;
}

for (const button of [ribbon, mapToggle]) {
  button.addEventListener('click', () => setCompact(!ribbon.classList.contains('is-compact')));
}
svg.addEventListener('focusin', () => { if (!ribbon.hidden) setCompact(true); });

// -------------------------------------------------------------------------
// Carga e renderização
// -------------------------------------------------------------------------
function showMapError() {
  showSoldOut(false);
  document.title = originalTitle;
  jsonLd.textContent = '';
  qs('#types-cards').innerHTML = originalTypes;
  qs('#load-error').classList.remove('hidden');
  qsa('#mesa, #hero-availability, #closed-notice, #group-note, #group-faq, .rv-map-frame')
    .forEach((node) => node.classList.add('hidden'));
  svg.replaceChildren();
  setText('#hero-title', 'Mapa das mesas');
  setText('#hero-subtitle', 'Atualize o mapa para consultar a disponibilidade.');
  setText('#hero-availability', '');
  setText('#map-title', 'Mapa das mesas');
  setText('#map-hint', 'A consulta das mesas falhou. Confira sua conexão e atualize o mapa.');
  setText('#hero-cta', 'Ver mapa das mesas');
  setText('#sticky-cta', 'Ver mapa das mesas');
  setText('#final-title', 'Detalhes da festa');
  setText('#final-subtitle', 'Confira o horário, o endereço e o que está incluso.');
  setText('#final-cta', 'Ver detalhes da festa');
  qs('#final-cta').href = '#evento';
}

function showConnectionStatus() {
  if (!qs('#load-error').classList.contains('hidden')) {
    setText('#map-status', '');
  } else if (realtimePaused) {
    setText('#map-status', 'A atualização em tempo real parou. Use o botão abaixo para consultar as mesas.');
  } else {
    setText('#map-status', data?.unconfirmed ? 'Algumas mesas ainda precisam de confirmação. Atualize o mapa.' : '');
  }
}

async function load() {
  if (!qs('#rv-archive').hidden) return false;
  if (!publicEdition()) return showArchive();
  const seq = ++loadSeq;
  mapRefresh.disabled = true;
  let result;
  try {
    result = await fetchReveillon(slug);
  } catch { /* Avisa abaixo se a conexão cair. */ }
  if (seq !== loadSeq) return false;
  mapRefresh.hidden = false;
  mapRefresh.disabled = false;
  if (!result) {
    showMapError();
    showConnectionStatus();
    return false;
  }
  if (result.event.slug !== slug || !(Date.parse(result.event.ends_at) > Date.now())) {
    showArchive();
    return false;
  }
  data = result;
  qs('#load-error').classList.add('hidden');
  qs('.rv-map-frame').classList.remove('hidden');
  showConnectionStatus();
  vars = eventTextVars(data.event);
  return true;
}

function typeOf(table) {
  return data.types.find((t) => t.id === table.type_id) || {};
}

function setText(sel, value) {
  const node = qs(sel);
  if (node && node.textContent !== (value ?? '')) node.textContent = value ?? '';
}

// "20:00" -> "20h", "02:30" -> "2h30"
function hourBR(ts, tz) {
  const [h, m] = timeBR(ts, tz).split(':');
  return `${Number(h)}h${m === '00' ? '' : m}`;
}

function fillList(sel, items) {
  const ul = qs(sel);
  ul.innerHTML = (items || []).map((i) => `<li>${esc(fillTemplate(i, vars))}</li>`).join('');
}

function renderStatic() {
  const e = data.event;
  const t = e.texts || {};
  const venue = e.venue_name || 'Sir Fisher';
  setText('#hero-kicker', t.hero_kicker);
  const day = new Date(e.starts_at).toLocaleDateString('pt-BR', { timeZone: e.timezone, day: 'numeric', month: 'long', year: 'numeric' });
  const hours = `das ${hourBR(e.starts_at, e.timezone)} às ${hourBR(e.ends_at, e.timezone)}`;
  setText('#hero-when', `${day} · ${hours} · ${venue}, Beira-Mar de Fortaleza`);
  const street = String(e.address || '').replace(/\s+[—–-]\s+/, ', no ').replace(/,?\s*Fortaleza\/CE$/, '');
  setText('#intro', `O ${e.name} do ${venue} é na ${longDateBR(e.starts_at, e.timezone)}, ${hours}, no nosso salão de frente para o mar${street ? ` na ${street}` : ''}, em Fortaleza. Cada mesa inclui um crédito de consumação para usar no cardápio da casa.`);

  if (t.experience_title) setText('#experience-title', t.experience_title);
  // "Título | texto", um por momento, na ordem das fotos da página.
  (t.moments || []).forEach((line, i) => {
    const [title, text] = String(line).split('|').map((s) => s.trim());
    const fig = qsa('.rv-moment')[i];
    if (!fig || !title) return;
    fig.querySelector('.js-moment-title').textContent = title;
    fig.querySelector('.js-moment-text').textContent = text || '';
  });
  setText('#proof-line', t.proof_line);
  qs('#proof-line').classList.toggle('hidden', !t.proof_line);
  renderFaq(e, t);

  const dateStr = longDateBR(e.starts_at, e.timezone);
  setText('#fact-date', dateStr.charAt(0).toUpperCase() + dateStr.slice(1));
  setText('#fact-time', `Das ${hourBR(e.starts_at, e.timezone)} às ${hourBR(e.ends_at, e.timezone)}`);
  setText('#fact-venue', e.venue_name);
  const addr = qs('#fact-address');
  addr.textContent = e.address || '';
  addr.href = e.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.address)}` : '#';

  setText('#included-title', t.included_title);
  fillList('#included-list', e.included_items);
  setText('#menu-note', fillTemplate(t.menu_note, vars));
  const menu = qs('#menu-link');
  if (e.menu_url) menu.href = e.menu_url; else menu.classList.add('hidden');

  setText('#group-note', fillTemplate(t.group_note, vars));
  setText('#guarantee-inline', fillTemplate(t.guarantee_note, vars));
  qsa('.js-child-age').forEach((n) => { n.textContent = String(e.child_max_age); });
  setText('#children-hint', money(e.child_discount) ? `${money(e.child_discount)} de desconto cada` : '');

  qs('#terms-body').textContent = data.terms?.body || '';

  const wa = waHref(e.whatsapp_number, `Olá! Tenho uma dúvida sobre o ${e.name}.`);
  qs('#footer-whatsapp').href = wa;
  qs('#closed-whatsapp').href = wa;
  qs('#final-whatsapp').href = wa;

  qs('#legend-types').innerHTML = data.types.map((ty) => `
    <span class="rv-chip" style="--rv-type:${esc(ty.color)}"><i></i>${esc(ty.name)}</span>`).join('');

  setText('#closed-text', fillTemplate(t.closed_message, vars));
}

// Perguntas frequentes: as extras do painel (texts.faq, "Pergunta | Resposta")
// e as que já existem em outros textos (pagamento, crianças, termos), para não
// haver duas versões da mesma regra.
const DEFAULT_FAQ = [
  'Dá para ver a queima de fogos? | Sim. Da nossa orla dá para ver a queima oficial do Aterro e também as de vários clubes e hotéis da Beira-Mar.',
  'Tem música? | DJ e cantor ao vivo durante toda a noite.',
];

// O prazo original vale para a edição toda. A liberação de uma mesa depois
// dele não autoriza a página a oferecer outra data para o saldo.
function balanceNotice(due) {
  if (!due || due >= todayISO()) return '';
  return `O prazo original para pagar o saldo terminou em ${esc(dateBR(due))}. Antes de fazer uma nova pré-reserva, <a href="https://www.sirfisher.com.br/whatsapp/" target="_blank" rel="noopener">confirme o pagamento com a equipe pelo WhatsApp</a>.`;
}

function renderFaq(e, t) {
  const f = (s) => fillTemplate(s, vars);
  const para = (s) => (s ? `<p>${esc(f(s))}</p>` : '');
  const list = (items) => (items?.length ? `<ul>${items.map((i) => `<li>${esc(f(i))}</li>`).join('')}</ul>` : '');
  const custom = (t.faq?.length ? t.faq : DEFAULT_FAQ).map((line) => {
    const [q, ...a] = String(line).split('|');
    return [q.trim(), para(a.join('|').trim())];
  });
  const balance = balanceNotice(e.balance_due_date);
  const items = [
    ['Que horas começa e termina?', para(`Das ${hourBR(e.starts_at, e.timezone)} às ${hourBR(e.ends_at, e.timezone)}.`)],
    ['O valor é por pessoa ou por mesa?', priceFaq()],
    ['Onde fica?', e.address ? para(`No ${e.venue_name || 'Sir Fisher'}: ${e.address}, em frente ao Jardim Japonês.`) : ''],
    ...custom,
    ['Como funciona a consumação?', para(t.menu_note)],
    ['Como faço o pagamento?', [t.pix_note, t.card_note, t.guarantee_note].map(para).join('')
      + (balance ? `<p>${balance}</p>` : para(t.balance_note))],
    ['Posso levar crianças?', list(t.children_rules)],
    ['Somos um grupo grande. Como fazemos?', para(t.group_note), 'group-faq'],
    ['Quais são as regras e o cancelamento?', list(t.terms_summary)],
  ].filter(([q, a]) => q && a);
  qs('#faq-list').innerHTML = items.map(([q, a, id]) => `
    <details class="rv-faq__item"${id ? ` id="${id}"` : ''}><summary>${esc(q)}</summary><div class="rv-faq__a">${a}</div></details>`).join('');
}

// Resposta montada dos tipos de mesa do banco, para nunca divergir do preço real.
function priceFaq() {
  const types = data.types.filter((ty) => ty.table_price != null);
  if (!types.length) return '';
  const lines = types.map((ty) => {
    const who = ty.included_people > 2 ? `até ${ty.included_people} pessoas` : `${ty.included_people} pessoas`;
    return `${ty.name}: ${money(ty.table_price)} para ${who}, com ${money(ty.table_consumption)} de consumação.`;
  });
  const extra = types.find((ty) => ty.allows_extra_chairs);
  if (extra) {
    const names = types.filter((ty) => ty.allows_extra_chairs).map((ty) => ty.name.toLowerCase()).join(' ou ');
    lines.push(`Cadeira extra (${names}): ${money(extra.extra_chair_price)}, com ${money(extra.extra_chair_consumption)} de consumação.`);
  }
  return `<p>Por mesa. Cada tipo tem um valor fixo, que cobre um número de pessoas e já inclui um crédito de consumação:</p>
    <ul>${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;
}

// Só insere ofertas da edição publicada após uma consulta válida.
function syncEventJsonLd(open, available) {
  const e = data.event;
  const url = 'https://reservas.sirfisher.com.br/reveillon';
  const ld = {
    '@context': 'https://schema.org', '@type': 'Event', name: e.name,
    startDate: e.starts_at, endDate: e.ends_at, url,
    location: { '@type': 'Place', name: e.venue_name, address: e.address },
  };
  ld.offers = data.types.filter((ty) => ty.table_price != null).map((ty) => {
    const ofType = open.filter((tb) => tb.type_id === ty.id);
    const free = available && ofType.some((tb) => tb.state === 'livre');
    const sold = data.soldOutTypes.has(ty.id);
    return {
      '@type': 'Offer',
      name: `${ty.name} (valor da mesa, ${ty.included_people > 2 ? 'cobre ' : ''}${ty.included_people} pessoas)`,
      price: Number(ty.table_price).toFixed(2),
      priceCurrency: 'BRL',
      availability: free ? 'https://schema.org/InStock' : sold ? 'https://schema.org/SoldOut' : undefined,
      url,
    };
  });
  jsonLd.textContent = JSON.stringify(ld);
}

// O encerramento independe da rede e de novas consultas ao mapa.
function scheduleArchive(deadline) {
  clearTimeout(endTimer);
  const remaining = deadline - Date.now();
  if (!(remaining > 0)) return showArchive();
  endTimer = setTimeout(() => scheduleArchive(deadline), Math.min(remaining, 2147483647));
}

function showArchive() {
  clearTimeout(endTimer);
  loadSeq++;
  qs('#rv-archive').hidden = false;
  qs('#rv-sale').hidden = true;
  qs('#terms-dialog').close();
  qs('#edition-name').textContent = data?.event.name || 'Réveillon no Sir Fisher';
  qs('#footer-whatsapp').href = 'https://www.sirfisher.com.br/whatsapp/';
  document.title = originalTitle;
  jsonLd.remove();
  document.removeEventListener('visibilitychange', refreshVisible);
  window.removeEventListener('online', refreshVisible);
  window.scrollTo(0, 0);
}

// Atualiza as chamadas junto com o mapa, inclusive quando uma mesa volta a ficar livre.
function renderAvailability() {
  const open = data.tables.filter((tb) => tb.state !== 'bloqueada');
  const free = open.filter((tb) => tb.state === 'livre').length;
  const e = data.event;
  const t = e.texts || {};
  const deadline = Math.min(Date.parse(e.ends_at), Date.parse(publicEdition()?.endsAt));
  if (!(deadline > Date.now())) return showArchive();
  scheduleArchive(deadline);
  const available = e.sales_open && free > 0;
  const soldOut = data.soldOut;
  showSoldOut(soldOut);
  const status = soldOut ? 'Mesas esgotadas'
    : e.sales_open ? 'Sem mesas livres no momento' : 'Vendas encerradas';
  const info = e.sales_open ? 'Se uma mesa for liberada, ela aparecerá como livre no mapa.' : 'Confira os detalhes da festa abaixo.';
  const cta = available ? 'Escolher minha mesa' : 'Ver mapa das mesas';
  setText('#hero-title', available ? t.hero_title || e.name : status);
  setText('#hero-subtitle', available ? fillTemplate(t.hero_subtitle, vars) : soldOut ? `Obrigado a todos que reservaram! ${info}` : info);
  setText('#hero-cta', cta);
  setText('#sticky-cta', cta);
  setText('#map-title', available ? 'Escolha sua mesa no mapa' : 'Mapa das mesas');
  setText('#map-hint', available ? 'Toque numa mesa livre para ver o valor.' : info);
  qs('#closed-notice').classList.toggle('hidden', !!e.sales_open);
  qsa('#group-note, #group-faq').forEach((node) => node.classList.toggle('hidden', !available || free < 2));
  setText('#final-title', available ? t.final_title || e.name : 'Já reservou sua mesa?');
  setText('#final-subtitle', available ? fillTemplate(t.final_subtitle, vars) : 'Confira o horário, o endereço e o que está incluso na sua reserva.');
  setText('#final-cta', available ? cta : 'Ver detalhes da festa');
  qs('#final-cta').href = available ? '#mapa' : '#evento';

  // As prévias de compartilhamento podem ficar em cache. Preserve o texto
  // neutro do HTML e atualize a aba e as ofertas com a situação do mapa.
  document.title = `${e.name} na Beira-Mar de Fortaleza${available ? '' : ' | ' + status} | ${e.venue_name || 'Sir Fisher'}`;

  // Visita à página esgotada, sem dados da reserva ou recontagem a cada atualização.
  if (soldOut && e.tracking?.ga4 && !measuredSoldOut && typeof window.gtag === 'function') {
    measuredSoldOut = true;
    try { window.gtag('event', 'reveillon_sold_out_view', { send_to: 'G-F40Z5Y9QT6' }); }
    catch { /* A medição não interfere no mapa. */ }
  }
  const avail = qs('#hero-availability');
  const msg = available && free / open.length <= 0.6
    ? `${free === 1 ? 'Resta 1' : 'Restam ' + free} das ${open.length} mesas.` : '';
  avail.textContent = msg;
  avail.classList.toggle('hidden', !msg);
  syncEventJsonLd(open, available);

  qs('#types-cards').innerHTML = data.types.map((ty) => {
    const ofType = open.filter((tb) => tb.type_id === ty.id);
    if (!ofType.length) return '';
    const n = available ? ofType.filter((tb) => tb.state === 'livre').length : 0;
    const left = data.soldOutTypes.has(ty.id) ? 'Esgotadas'
      : n === 0 ? 'Indisponíveis' : n === 1 ? 'Última disponível' : `${n} disponíveis`;
    const inc = ty.included_people;
    let people = `Valor da mesa para até ${inc} pessoas`;
    if (ty.allows_extra_chairs && ty.max_people > inc) people += ` · até ${ty.max_people} com cadeiras extras`;
    const price = ty.table_price != null ? `
        <p class="rv-type__price">${esc(money(ty.table_price))}</p>
        <p class="rv-type__cons">${esc(money(ty.table_consumption))} de consumação inclusa</p>` : '';
    return `
      <article class="rv-type${n === 0 ? ' is-out' : ''}" style="--rv-type:${esc(ty.color)}">
        <h3><i aria-hidden="true"></i>${esc(ty.name)}</h3>
        <p class="rv-type__desc">${esc(ty.description || '')}</p>
        <p class="rv-type__people">${esc(people)}</p>${price}
        <p class="rv-type__left">${esc(left)}</p>
        <a href="#mapa" class="rv-link">Ver no mapa →</a>
      </article>`;
  }).join('');
}

function drawMap() {
  if (!qs('#load-error').classList.contains('hidden')) return;
  renderMap(svg, {
    map: data.event.map,
    types: data.types,
    tables: data.tables,
    stateOf: (t) => t.state,
    selectedId: selected?.id,
    onSelect: selectTable,
  });
  renderAvailability();
}

// Zoom só do mapa: pinça com dois dedos, botões − / + e Ctrl+roda no computador.
// Muda a largura do SVG (o viewBox mantém a proporção) e ajusta a rolagem para o
// ponto entre os dedos ficar parado. Vai de "mapa inteiro na tela" a 2,5×.
function initMapZoom() {
  const wrap = svg.parentElement;
  const frame = wrap.parentElement;
  let base = 0;
  const width = () => svg.getBoundingClientRect().width;

  function setWidth(target, cx, cy, initial = false) {
    if (!initial && !ribbon.hidden) setCompact(true);
    if (!base) base = width();
    const lo = Math.min(1, wrap.clientWidth / base);
    const next = Math.min(Math.max(target, base * lo), base * 2.5);
    const old = width();
    if (Math.abs(next - old) < 0.5) return;
    const rect = wrap.getBoundingClientRect();
    const px = (cx ?? rect.left + rect.width / 2) - rect.left;
    const fx = px + wrap.scrollLeft;
    const fy = cy == null ? 0 : cy - svg.getBoundingClientRect().top;
    const k = next / old;
    svg.style.width = `${next}px`;
    svg.style.maxWidth = 'none';
    wrap.scrollLeft = fx * k - px;
    if (fy) window.scrollBy(0, fy * (k - 1));
  }

  let pinch = null;
  const dist = (e) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
  frame.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) pinch = { d: dist(e), w: width() };
  }, { passive: true });
  frame.addEventListener('touchmove', (e) => {
    if (e.touches.length !== 2 || !pinch) return;
    e.preventDefault();
    const mx = (e.touches[0].clientX + e.touches[1].clientX) / 2;
    const my = (e.touches[0].clientY + e.touches[1].clientY) / 2;
    setWidth(pinch.w * (dist(e) / pinch.d), mx, my);
  }, { passive: false });
  frame.addEventListener('touchend', (e) => { if (e.touches.length < 2) pinch = null; });
  frame.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    setWidth(width() * (e.deltaY < 0 ? 1.1 : 0.9), e.clientX, e.clientY);
  }, { passive: false });
  qsa('.rv-zoom button').forEach((b) => b.addEventListener('click', () => {
    setWidth(width() * (b.dataset.zoom === 'in' ? 1.35 : 1 / 1.35));
  }));

  // No celular o mapa abre inteiro na tela; quem quiser aproxima.
  if (wrap.scrollWidth > wrap.clientWidth) setWidth(wrap.clientWidth, null, null, true);
}

// Botão fixo no celular: aparece depois do topo e some quando o mapa, o
// formulário, a confirmação ou a chamada final estão na tela.
function initStickyCta() {
  const sticky = qs('#sticky-cta');
  if (!('IntersectionObserver' in window)) return;
  const visible = new Set();
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => (en.isIntersecting ? visible.add(en.target) : visible.delete(en.target)));
    const show = visible.size === 0;
    sticky.classList.toggle('is-on', show);
    sticky.setAttribute('aria-hidden', String(!show));
    sticky.tabIndex = show ? 0 : -1;
  });
  ['.rv-hero', '#mapa', '#mesa', '#sucesso', '#final'].forEach((sel) => io.observe(qs(sel)));
}

// -------------------------------------------------------------------------
// Escolha de mesa + simulação
// -------------------------------------------------------------------------
function selectTable(table) {
  if (!data.event.sales_open) {
    showToast(fillTemplate(data.event.texts?.closed_message, vars));
    return;
  }
  if (table.state !== 'livre') {
    showToast(`A mesa ${table.label} está ${stateLabel(table.state)}.`);
    return;
  }
  selected = table;
  const ty = typeOf(table);
  counts = { adults: Math.max(1, ty.included_people || ty.min_people || 1), children: 0, infants: 0 };
  lastSim = null;
  drawMap();
  renderTablePanel();
  qs('#mesa').classList.remove('hidden');
  qs('#form-alert-area').innerHTML = '';
  qs('#mesa').scrollIntoView({ behavior: 'smooth', block: 'start' });
  simulate();
}

function peopleRange(ty) {
  if (ty.min_people === ty.max_people) return `${ty.max_people} pessoas`;
  if (ty.min_people <= 1) return `até ${ty.max_people} pessoas`;
  return `de ${ty.min_people} a ${ty.max_people} pessoas`;
}

function renderTablePanel() {
  const ty = typeOf(selected);
  qs('#tp-dot').style.background = ty.color;
  setText('#tp-title', `${ty.name} ${selected.label}`);
  setText('#tp-desc', ty.description);
  const facts = [
    ['Pessoas', peopleRange(ty) + (ty.max_people > ty.included_people ? ` (valor cobre ${ty.included_people})` : '')],
    ['Valor da mesa', money(ty.table_price)],
    ['Consumação inclusa', money(ty.table_consumption)],
  ];
  if (ty.allows_extra_chairs && ty.max_people > ty.included_people) {
    facts.push([`Cadeira extra (a partir da ${ty.included_people + 1}ª pessoa)`,
      `${money(ty.extra_chair_price)} com ${money(ty.extra_chair_consumption)} de consumação`]);
  }
  qs('#tp-facts').innerHTML = facts.map(([k, v]) => `<li><span>${esc(k)}</span><strong>${esc(v)}</strong></li>`).join('');
  setText('#adults-hint', ty.min_people > 1 ? `Mínimo de ${ty.min_people} pessoas na mesa` : '');
  const rules = data.event.texts?.children_rules || [];
  qs('[data-field="infants"] .hint').textContent = rules[0] ? fillTemplate(rules[0], vars) : '';
  renderSteppers();
}

function renderSteppers() {
  const ty = typeOf(selected);
  const limits = {
    adults: [1, ty.max_people - counts.children],
    children: [0, ty.max_people - counts.adults],
    infants: [0, ty.max_infants],
  };
  qsa('.rv-stepper').forEach((row) => {
    const field = row.dataset.field;
    const [min, max] = limits[field];
    row.querySelector('output').textContent = String(counts[field]);
    row.querySelector('[data-step="-1"]').disabled = counts[field] <= min;
    row.querySelector('[data-step="1"]').disabled = counts[field] >= max;
  });
  // Valor fixo da mesa: com menos gente o preço não cai, e isso precisa estar
  // dito na hora, senão parece erro.
  const seated = counts.adults + counts.children;
  const note = qs('#fixed-note');
  note.textContent = seated < ty.included_people
    ? `O valor da mesa é o mesmo para até ${ty.included_people} pessoas. A consumação de ${money(ty.table_consumption)} fica para o grupo.`
    : '';
  note.classList.toggle('hidden', !note.textContent);
}

qsa('.rv-stepper').forEach((row) => {
  row.addEventListener('click', (evt) => {
    const btn = evt.target.closest('button[data-step]');
    if (!btn || btn.disabled || !selected) return;
    counts[row.dataset.field] = Math.max(0, counts[row.dataset.field] + Number(btn.dataset.step));
    renderSteppers();
    simulateDebounced();
  });
});

async function simulate() {
  if (!selected) return;
  const seq = ++simSeq;
  qs('#sim-box').classList.add('is-loading');
  const { data: sim, error } = await supabase.rpc('rv_simulate', {
    p_table_id: selected.id,
    p_adults: counts.adults,
    p_children: counts.children,
    p_infants: counts.infants,
  });
  if (seq !== simSeq) return;
  qs('#sim-box').classList.remove('is-loading');
  if (error) {
    showSimMessage(parseDbError(error).text);
    lastSim = null;
    qs('#submit-btn').disabled = true;
    return;
  }
  lastSim = sim;
  renderSim(sim);
}
const simulateDebounced = debounce(simulate, 180);

function showSimMessage(text) {
  const box = qs('#sim-message');
  box.textContent = text || '';
  box.classList.toggle('hidden', !text);
}

function renderSim(sim) {
  const p = sim.price;
  const a = sim.after_deposit;
  const ty = typeOf(selected);
  const lines = [[`Mesa ${selected.label} (até ${ty.included_people} pessoas)`, money(p.table_amount)]];
  if (p.extra_chairs > 0) lines.push([`${p.extra_chairs} cadeira${p.extra_chairs > 1 ? 's' : ''} extra${p.extra_chairs > 1 ? 's' : ''}`, money(p.extra_chairs_amount)]);
  if (Number(p.children_discount) > 0) lines.push([`Desconto de ${counts.children} criança${counts.children > 1 ? 's' : ''}`, `− ${money(p.children_discount)}`]);
  lines.push(['Consumação inclusa', money(p.consumption_total)]);
  qs('#sim-lines').innerHTML = lines.map(([k, v]) => `<li><span>${esc(k)}</span><strong>${esc(v)}</strong></li>`).join('');
  setText('#sim-total', money(p.total));
  setText('#sim-pix-label', `No Pix (−${pct(sim.pix_discount_pct)}%)`);
  setText('#sim-total-pix', money(p.total_pix));

  const tz = data.event.timezone;
  const balance = balanceNotice(sim.balance_due_date);
  const notice = qs('#balance-notice');
  notice.innerHTML = balance;
  notice.classList.toggle('hidden', !balance);
  const balanceLabel = balance || !sim.balance_due_date ? 'Saldo' : `Saldo até ${dateBR(sim.balance_due_date)}`;
  qs('#sim-plan').innerHTML = `
    <li><span>Sinal de ${esc(pct(sim.deposit_pct))}% até ${esc(dateTimeBR(sim.hold_expires_at_preview, tz))}</span>
        <strong>${esc(money(p.deposit_min_pix))} no Pix<br><small>ou ${esc(money(p.deposit_min))} no cartão, presencial</small></strong></li>
    <li><span>${esc(balanceLabel)}</span>
        <strong>${esc(money(a.balance_pix))} no Pix<br><small>ou ${esc(money(a.balance))} no cartão, presencial</small></strong></li>`;

  showSimMessage(sim.valid ? '' : sim.message);
  qs('#submit-btn').disabled = !sim.valid;
  if (!sim.valid && sim.error_code === 'TABLE_TAKEN') refresh();
}

qs('#tp-close').addEventListener('click', closePanel);

function closePanel() {
  selected = null;
  qs('#mesa').classList.add('hidden');
  drawMap();
  qs('#mapa').scrollIntoView({ behavior: 'smooth' });
}

// -------------------------------------------------------------------------
// Envio
// -------------------------------------------------------------------------
const phoneInput = qs('#phone');
phoneInput.addEventListener('input', () => { phoneInput.value = maskPhone(phoneInput.value); });

function formAlert(text) {
  qs('#form-alert-area').innerHTML = text ? `<div class="alert alert--danger">${esc(text)}</div>` : '';
}

qs('#rv-form').addEventListener('submit', async (evt) => {
  evt.preventDefault();
  formAlert('');
  if (!selected || !lastSim?.valid) {
    formAlert(lastSim?.message || 'Escolha uma mesa livre e a quantidade de pessoas.');
    return;
  }
  const name = qs('#name').value.trim();
  const phone = phoneInput.value.trim();
  const email = qs('#email').value.trim();
  if (!name || !phone || !email) {
    formAlert('Preencha nome, WhatsApp e e-mail.');
    return;
  }
  if (!qs('#accept_terms').checked) {
    formAlert('Para continuar, leia e aceite os termos do evento.');
    return;
  }

  const btn = qs('#submit-btn');
  setLoading(btn, true, 'Reservando...');
  const { data: result, error } = await supabase.rpc('rv_create_prebooking', {
    p_table_id: selected.id,
    p_adults: counts.adults,
    p_children: counts.children,
    p_infants: counts.infants,
    p_name: name,
    p_phone: phone,
    p_email: email,
    p_terms_id: data.terms?.id || null,
    p_accept_terms: true,
    p_marketing_opt_in: qs('#marketing_opt_in').checked,
    p_notes: qs('#notes').value.trim() || null,
    p_honeypot: qs('#website').value || null,
    p_attribution: await reservationAttribution(),
  });
  setLoading(btn, false);

  if (error) {
    const { code, text } = parseDbError(error);
    formAlert(text);
    if (code === 'TABLE_TAKEN') {
      await refresh();
      closePanel();
      showToast(text, 'danger');
    }
    if (code === 'TERMS_OUTDATED') await refresh(true);
    return;
  }

  justBookedTableId = selected.id;
  trackPrebooking(result, { name, phone, email });
  saveBooking(result);
  showSuccess(result);
  refresh();
});

// A última pré-reserva fica salva no aparelho do cliente até o prazo do sinal:
// no celular, abrir o WhatsApp pode descartar a aba, e sem isto ele perderia
// o código e a chave Pix.
const BOOKING_KEY = 'sf_rv_last_booking';

function saveBooking(r) {
  try { window.localStorage.setItem(BOOKING_KEY, JSON.stringify(r)); } catch { /* storage bloqueado */ }
}

function loadBooking() {
  try {
    const r = JSON.parse(window.localStorage.getItem(BOOKING_KEY) || 'null');
    if (r && new Date(r.hold_expires_at) > new Date()) return r;
    window.localStorage.removeItem(BOOKING_KEY);
  } catch { /* storage bloqueado ou dado inválido */ }
  return null;
}

function showSuccess(r) {
  const e = data.event;
  const t = e.texts || {};
  const p = r.price;
  const tz = r.timezone || e.timezone;
  qs('#mesa').classList.add('hidden');
  qs('#sucesso').classList.remove('hidden');
  selected = null;

  setText('#success-title', t.success_title);
  setText('#success-code', r.public_code);
  setText('#success-note', fillTemplate(t.success_note, vars));

  const people = r.infants ? `${r.party_size} + ${r.infants} de colo` : String(r.party_size);
  const rows = [
    ['Mesa', `${r.table_type} ${r.table_label}`],
    ['Pessoas', people],
    ['Total', money(p.total)],
    [`No Pix (−${pct(r.pix_discount_pct)}%)`, money(p.total_pix)],
    ['Consumação inclusa', money(p.consumption_total)],
    [`Sinal (${pct(r.deposit_pct)}%)`, `${money(p.deposit_min_pix)} no Pix · ${money(p.deposit_min)} no cartão`],
    ['Prazo do sinal', dateTimeBR(r.hold_expires_at, tz)],
    ['Saldo até', dateBR(r.balance_due_date)],
  ];
  qs('#success-summary').innerHTML = rows.map(([k, v]) => `<li><span>${esc(k)}</span><strong>${esc(v)}</strong></li>`).join('');

  if (r.pix_key) {
    qs('#pix-box').classList.remove('hidden');
    qs('#no-pix').classList.add('hidden');
    setText('#pix-type', r.pix_key_type ? `(${String(r.pix_key_type).toUpperCase()})` : '');
    setText('#pix-key', formatPixKey(r.pix_key, r.pix_key_type));
    setText('#pix-holder', r.pix_holder || '');
    qs('#pix-copy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(String(r.pix_key));
        showToast('Chave Pix copiada.');
      } catch {
        showToast('Não deu para copiar. Selecione a chave e copie manualmente.', 'danger');
      }
    };
  } else {
    qs('#pix-box').classList.add('hidden');
    qs('#no-pix').classList.remove('hidden');
    setText('#no-pix', fillTemplate(t.no_pix_message, vars));
  }

  setText('#success-deadline', `${fillTemplate(t.guarantee_note, vars)} Prazo: ${dateTimeBR(r.hold_expires_at, tz)}.`);
  const msg = fillTemplate(e.whatsapp_template, bookingMessageVars(r, e));
  qs('#success-whatsapp').href = waHref(r.whatsapp || e.whatsapp_number, msg);
  qs('#success-help').href = waHref(r.whatsapp || e.whatsapp_number,
    `Olá! Tenho uma dúvida sobre a minha pré-reserva ${r.public_code} do ${e.name}.`);
  setText('#my-booking-link', `Ver minha pré-reserva ${r.public_code}`);
  qs('#my-booking').classList.remove('hidden');
  qs('#sucesso').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// Só rola até o mapa: a confirmação continua na página, logo abaixo.
qs('#success-back').addEventListener('click', () => {
  qs('#mapa').scrollIntoView({ behavior: 'smooth' });
});

// Conversões de Ads do réveillon: preparadas, mas só disparam se ligadas em
// rv_events.tracking (padrão: tudo desligado).
async function trackPrebooking(r, customer) {
  const tr = data.event.tracking || {};
  const value = Number(r.price?.total || 0);
  try {
    if (tr.ga4 && typeof window.gtag === 'function') {
      window.gtag('event', 'reveillon_prebooking', {
        currency: 'BRL', value, reservation_code: r.public_code, table_type: r.table_type,
      });
    }
    if (tr.meta && window.sfGoogleAds?.getChoice() === 'granted' && typeof window.fbq === 'function') {
      window.fbq('track', 'Lead', { currency: 'BRL', value, content_name: data.event.name },
        { eventID: `sf-rv-${r.id}` });
    }
    if (tr.openai_ads) {
      initOpenAIAdsPixel();
      if (window.sfGoogleAds?.getChoice() === 'granted' && typeof window.oaiq === 'function') {
        window.oaiq('measure', 'lead_submitted', {
          type: 'customer_action', amount: Math.round(value * 100), currency: 'BRL',
        }, { event_id: `sf-oai-rv-${r.id}` });
      }
    }
  } catch (err) {
    // medição nunca pode atrapalhar a reserva
    console.warn('tracking', err);
  }
  return customer;
}

// -------------------------------------------------------------------------
// Termos
// -------------------------------------------------------------------------
const dialog = qs('#terms-dialog');
qsa('.js-open-terms').forEach((a) => a.addEventListener('click', (evt) => {
  evt.preventDefault();
  if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
}));
qs('#terms-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', (evt) => { if (evt.target === dialog) dialog.close(); });

// -------------------------------------------------------------------------
// O mapa recebe mudanças via Realtime. Se a conexão cair, o visitante
// pode consultar de novo no botão sem depender de consultas periódicas.
// -------------------------------------------------------------------------
async function refresh(full = false) {
  if (!(await load())) return;
  if (!initialized || full) renderStatic();
  const prevSelected = selected;
  if (prevSelected) {
    const now = data.tables.find((t) => t.id === prevSelected.id);
    if (!now || now.state !== 'livre') {
      if (prevSelected.id !== justBookedTableId) {
        showToast(`A mesa ${prevSelected.label} deixou de estar disponível.`, 'danger');
      }
      selected = null;
      qs('#mesa').classList.add('hidden');
    } else {
      selected = now;
      if (qs('#mesa').classList.contains('hidden')) {
        qs('#mesa').classList.remove('hidden');
        simulate();
      }
    }
  }
  drawMap();
  if (!initialized) {
    initialized = true;
    centerMapScroll(svg);
    initMapZoom();
    initStickyCta();
    const saved = loadBooking();
    if (saved) showSuccess(saved);
    subscribe();
  }
}
const refreshDebounced = debounce(refreshVisible, 400);

function refreshVisible() {
  if (!document.hidden) refresh();
}

function subscribe() {
  supabase
    .channel('rv-table-state')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'rv_table_state' }, refreshDebounced)
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        realtimePaused = false;
        showConnectionStatus();
        refreshVisible(); // Recupera uma eventual mudança ocorrida durante a conexão.
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        realtimePaused = true;
        showConnectionStatus();
      }
    });
}

function init() {
  scheduleArchive(Date.parse(publicEdition()?.endsAt));
  initAttribution();
  mapRefresh.addEventListener('click', () => refresh());
  document.addEventListener('visibilitychange', refreshVisible);
  window.addEventListener('online', refreshVisible);
  refresh().then(() => {
    if (location.hash === '#mapa') qs('#mapa').scrollIntoView();
  });
}

init();
