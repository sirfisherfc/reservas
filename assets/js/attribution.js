import { OPENAI_ADS_PIXEL_ID } from './config.js';
import { reservationFunnelContext } from './reservation-funnel.js?v=20261022';
import { bookingDimensions } from './booking-channel.js?v=20261216';

const STORAGE_KEY = 'sf_attribution_v1';
const COOKIE_KEY = 'sf_attribution_v1';
const ATTRIBUTION_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const GOOGLE_CLICK_KEYS = ['gclid', 'gbraid', 'wbraid'];
const validGoogleClick = (value) => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,255}$/.test(value);
const ADVERTISING_KEYS = [
  'oppref', 'fbclid', ...GOOGLE_CLICK_KEYS, 'utm_id', 'campaign_id', 'ad_group_id', 'ad_id',
];
const TRACKED_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', ...ADVERTISING_KEYS];
let capturedDocument = null;
let advertisingListener = false;
let measuredPage = false;
const confirmedGa4Ids = new Set();
function advertisingAllowed() {
  return Boolean(window.sfGoogleAds && window.sfGoogleAds.getChoice() === 'granted');
}
function safeUrl(value) {
  try { const u = new URL(value); return u.origin + u.pathname; } catch { return null; }
}

function readCookie(name) {
  try {
    const prefix = `${name}=`;
    const entry = document.cookie.split('; ').find((item) => item.startsWith(prefix));
    if (!entry) return null;
    return decodeURIComponent(entry.slice(prefix.length));
  } catch {
    // O próprio acesso a document.cookie pode gerar SecurityError.
    return null;
  }
}

function loadStoredAttribution() {
  let local = null;
  try {
    local = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    // Bloqueio de storage não pode impedir uma reserva; tenta o cookie.
  }
  const parse = (raw) => {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      if (typeof parsed.captured_at !== 'string') return null;
      const capturedAt = Date.parse(parsed.captured_at);
      const age = Date.now() - capturedAt;
      return Number.isFinite(capturedAt) && capturedAt > 0
        && age >= 0 && age < ATTRIBUTION_TTL_MS ? parsed : null;
    } catch {
      // Atributos corrompidos não impedem uma reserva.
      return null;
    }
  };
  const localValue = parse(local);
  const sharedValue = parse(readCookie(COOKIE_KEY));
  if (!localValue) return sharedValue || {};
  if (!sharedValue) return localValue;
  return (Date.parse(sharedValue.captured_at) || 0) > (Date.parse(localValue.captured_at) || 0)
    ? sharedValue : localValue;
}

function persistAttribution(attribution) {
  const value = JSON.stringify(attribution);
  try {
    window.localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Privacidade do navegador pode bloquear storage local.
  }

  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  const domain = window.location.hostname.endsWith('.sirfisher.com.br')
    ? '; Domain=.sirfisher.com.br'
    : '';
  const capturedAt = Date.parse(attribution.captured_at);
  const remainingSeconds = Math.max(0, Math.floor((capturedAt + ATTRIBUTION_TTL_MS - Date.now()) / 1000));
  try {
    document.cookie = `${COOKIE_KEY}=${encodeURIComponent(value)}; Max-Age=${remainingSeconds}; Path=/${domain}; SameSite=Lax${secure}`;
  } catch {
    // Sem cookies, ainda há a URL da reserva e, quando permitido, localStorage.
  }
}

function limitedValue(value, max = 255) {
  return typeof value === 'string' && value.length <= max ? value : null;
}

// O client_id do GA4 mora no cookie _ga ("GA1.1.1393530077.1788738227"); o
// identificador da sessao mora em _ga_<container> ("GS1.1.s1788738226$o1$..."),
// onde <container> e o ID de medicao sem o prefixo "G-". Guardar os dois na
// reserva e o que permite cruzar a linha do banco com a sessao do GA4 — e e o
// que a Measurement Protocol exige para registrar o comparecimento depois.
const GA_MEASUREMENT_ID = 'G-F40Z5Y9QT6';

function gaClientId() {
  const raw = readCookie('_ga');
  if (!raw) return null;
  const parts = raw.split('.');
  const id = parts.slice(-2).join('.');
  return parts.length >= 4 && /^\d+\.\d+$/.test(id) ? id : null;
}

function gaSessionId() {
  const raw = readCookie(`_ga_${GA_MEASUREMENT_ID.replace(/^G-/, '')}`);
  if (!raw) return null;
  const match = /(?:^|[.$])s(\d+)/.exec(raw);
  if (match) return match[1];
  const legacy = /^GS1\.\d+\.(\d+)\./.exec(raw);
  return legacy ? legacy[1] : null;
}

// Usa a API da tag primeiro, sem depender do formato dos cookies. Se a tag
// estiver bloqueada, segue com os identificadores disponíveis após 800 ms.
function analyticsIdentifiers() {
  const fallback = { client_id: gaClientId(), session_id: gaSessionId() };
  if (typeof window.gtag !== 'function') return Promise.resolve(fallback);
  return new Promise((resolve) => {
    const result = { ...fallback };
    let remaining = 2;
    let finished = false;
    let timeout;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      resolve(result);
    };
    timeout = setTimeout(finish, 800);
    for (const field of ['client_id', 'session_id']) {
      try {
        window.gtag('get', GA_MEASUREMENT_ID, field, (value) => {
          if (finished) return;
          const text = value == null ? '' : String(value);
          const valid = field === 'client_id' ? /^\d+\.\d+$/.test(text) : /^\d+$/.test(text);
          if (valid && text.length <= 64) result[field] = text;
          if (--remaining === 0) finish();
        });
      } catch {
        if (--remaining === 0) finish();
      }
    }
  });
}

// O Meta grava _fbp (identifica o navegador) e _fbc (registra o clique no
// anuncio, derivado do fbclid). Sao os parametros que mais elevam a taxa de
// correspondencia da Conversions API depois do e-mail — sem eles o Meta chega a
// recusar o evento por dados de cliente insuficientes.
function metaFbp() { return readCookie('_fbp'); }
function metaFbc() { return readCookie('_fbc'); }

function hasExternalReferrer() {
  if (!document.referrer) return false;
  try {
    const hostname = new URL(document.referrer).hostname;
    return hostname !== 'sirfisher.com.br' && !hostname.endsWith('.sirfisher.com.br');
  } catch {
    return false;
  }
}

export function captureAttribution() {
  const params = new URLSearchParams(window.location.search);
  const incoming = {};
  const allowed = advertisingAllowed();
  // O referrer continua igual durante o formulário. A segunda captura,
  // feita ao reservar, conserva o instante da chegada deste documento.
  const firstCapture = capturedDocument !== document;
  const externalArrival = firstCapture && hasExternalReferrer();
  capturedDocument = document;

  TRACKED_KEYS.forEach((key) => {
    if (!allowed && ADVERTISING_KEYS.includes(key)) return;
    const max = key === 'oppref' ? 1024 : 255;
    const value = limitedValue(params.get(key), max);
    if (GOOGLE_CLICK_KEYS.includes(key) && !validGoogleClick(value)) return;
    if (value) incoming[key] = value;
  });
  // utm_id é o ID de campanha do GA4. O RPC já aceita campaign_id;
  // o campo explícito prevalece quando um link traz os dois valores.
  if (incoming.utm_id && !incoming.campaign_id) incoming.campaign_id = incoming.utm_id;

  const stored = loadStoredAttribution();
  if (!allowed) ADVERTISING_KEYS.forEach((key) => { delete stored[key]; });
  for (const key of GOOGLE_CLICK_KEYS) if (!validGoogleClick(stored[key])) delete stored[key];
  if (stored.landing_url) stored.landing_url = safeUrl(stored.landing_url);
  if (stored.referrer) stored.referrer = safeUrl(stored.referrer);
  if (stored.utm_source === 'site' && stored.utm_medium === 'organic') {
    // Remove apenas a campanha interna sintética; não inventa a origem perdida.
    for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']) delete stored[key];
  }

  // Chegada com campanha: sobrescreve, porque e a origem mais recente e mais
  // especifica que temos.
  if (Object.keys(incoming).length) {
    if (!externalArrival
        && Object.keys(incoming).every((key) => incoming[key] === stored[key])) {
      // Navegacao entre dominios preserva o clique original e sua data.
      persistAttribution(stored);
      return stored;
    }
    const attribution = {
      ...incoming,
      landing_url: safeUrl(window.location.href),
      referrer: safeUrl(document.referrer),
      captured_at: new Date().toISOString(),
    };
    persistAttribution(attribution);
    return attribution;
  }

  // Uma nova referência externa, mesmo sem UTMs, encerra o toque anterior.
  // O mesmo vale para um clique que a recusa impede de identificar.
  const untrackedClick = firstCapture && ADVERTISING_KEYS.some((key) => params.has(key));
  if (!stored.captured_at || externalArrival || untrackedClick) {
    const firstTouch = {
      landing_url: safeUrl(window.location.href),
      referrer: safeUrl(document.referrer),
      captured_at: new Date().toISOString(),
    };
    persistAttribution(firstTouch);
    return firstTouch;
  }

  // Retorno direto ou navegação interna mantém a data original.
  persistAttribution(stored);
  return stored;
}

export function initAttribution() {
  // O aviso carrega de forma assíncrona. Espere a leitura da preferência
  // compartilhada antes de limpar ou aceitar os identificadores de campanha.
  if (window.sfGoogleAds) captureAttribution();
  window.addEventListener('sf-advertising-consent', captureAttribution);
}

export async function reservationAttribution() {
  const identifiers = await analyticsIdentifiers();
  // A escolha pode ter mudado enquanto aguardávamos a tag.
  const a = captureAttribution();
  const googleClick = advertisingAllowed() && !a.utm_source && !a.utm_medium && !a.fbclid && !a.oppref
    && GOOGLE_CLICK_KEYS.some((key) => a[key]);
  return {
    ...(window.sfGoogleAds?.snapshot?.() || { advertising_consent: false }),
    oppref: limitedValue(a.oppref, 1024),
    utm_source: googleClick ? 'google' : limitedValue(a.utm_source),
    utm_medium: googleClick ? 'cpc' : limitedValue(a.utm_medium),
    utm_campaign: limitedValue(a.utm_campaign),
    utm_content: limitedValue(a.utm_content),
    utm_term: limitedValue(a.utm_term),
    campaign_id: limitedValue(a.campaign_id),
    ad_group_id: limitedValue(a.ad_group_id),
    ad_id: limitedValue(a.ad_id),
    landing_url: limitedValue(a.landing_url, 2000),
    referrer: limitedValue(a.referrer, 2000),
    captured_at: limitedValue(a.captured_at),
    // Lidos na hora do envio, nao do storage: a essa altura o GA4 ja gravou os
    // cookies, e o que vale e a sessao em que a reserva realmente aconteceu.
    ga_client_id: limitedValue(identifiers.client_id, 64),
    ga_session_id: limitedValue(identifiers.session_id, 64),
    meta_fbp: advertisingAllowed() ? limitedValue(metaFbp(), 255) : null,
    meta_fbc: advertisingAllowed() ? limitedValue(metaFbc(), 512) : null,
  };
}

// O mesmo id vai no Pixel (navegador) e na Conversions API (servidor). E assim
// que o Meta sabe que os dois sao o mesmo evento e nao conta a reserva duas
// vezes. A funcao existe em um lugar so para os dois lados nao divergirem.
export function metaScheduleEventId(reservationId) {
  return reservationId ? `sf-sched-${reservationId}` : null;
}

// O Pixel e a Conversions API da OpenAI usam o mesmo ID para desduplicar a
// reserva enviada pelo navegador e pelo servidor.
export function openAiScheduleEventId(reservationId) {
  return reservationId ? `sf-oai-sched-${reservationId}` : null;
}

async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function normalizeOpenAiPhone(raw) {
  const international = String(raw || '').trim().startsWith('+');
  let digits = String(raw || '').replace(/\D/g, '');
  // Sem "+", o número foi digitado no formato do Brasil e ganha o 55.
  if (!international && (digits.length === 10 || digits.length === 11)) digits = `55${digits}`;
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

function normalizeOpenAiName(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[\s!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/g, '');
}

async function openAiPixelUser({ email, phone, name } = {}) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const normalizedPhone = normalizeOpenAiPhone(phone);
  const nameParts = String(name || '').trim().split(/\s+/).filter(Boolean);
  const firstName = normalizeOpenAiName(nameParts[0]);
  const lastName = normalizeOpenAiName(nameParts.length > 1 ? nameParts[nameParts.length - 1] : '');
  // A localizacao do restaurante nao informa onde mora o visitante.
  const user = {};

  if (normalizedEmail.includes('@')) user.email_sha256 = await sha256Hex(normalizedEmail);
  if (normalizedPhone) user.phone_number_sha256 = await sha256Hex(normalizedPhone);
  if (firstName) user.first_name_sha256 = await sha256Hex(firstName);
  if (lastName) user.last_name_sha256 = await sha256Hex(lastName);

  return user;
}

export function measureReservationConfirmedMeta(result) {
  if (!advertisingAllowed() || typeof window.fbq !== 'function' || !result || !result.id) return;

  const partySize = Number(result.party_size) || 0;
  window.fbq('track', 'Schedule', {
    num_guests: partySize,
  }, { eventID: metaScheduleEventId(result.id) });
}

export function initOpenAIAdsPixel() {
  if (!advertisingListener && window.addEventListener) {
    advertisingListener = true;
    window.addEventListener('sf-advertising-consent', () => {
      initOpenAIAdsPixel(); measureReservationPageViewed();
    });
  }
  if (!advertisingAllowed() || !OPENAI_ADS_PIXEL_ID || window.oaiq) return;

  const queue = function queuePixelCall(...args) {
    queue.q.push(args);
  };
  queue.q = [];
  window.oaiq = queue;

  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://bzrcdn.openai.com/sdk/oaiq.min.js';
  document.head.appendChild(script);
  window.oaiq('consent', true);
  window.oaiq('init', { pixelId: OPENAI_ADS_PIXEL_ID });
}

export function measureReservationPageViewed() {
  if (!advertisingAllowed() || measuredPage || typeof window.oaiq !== 'function') return;
  measuredPage = true;
  window.oaiq('measure', 'page_viewed', {
    type: 'contents',
    contents: [{
      id: 'reservation_page',
      name: 'Reserva Sir Fisher Praia',
      content_type: 'page',
    }],
  });
}

// Espelha a reserva no GA4. O pixel da OpenAI continua sendo tratado em
// measureReservationConfirmed(); uma reserva ainda nao e receita realizada.
export function measureReservationConfirmedGA4(result, attribution) {
  if (typeof window.gtag !== 'function' || !result) return;
  if (result.id && confirmedGa4Ids.has(result.id)) return;

  const partySize = Number(result.party_size) || 0;
  window.gtag('event', 'reservation_confirmed', {
    ...reservationFunnelContext(),
    ...bookingDimensions(attribution),
    reservation_stage: 'confirmed',
    party_size: partySize,
  });
  if (result.id) confirmedGa4Ids.add(result.id);
}

export async function measureReservationConfirmed(result, customer) {
  if (!advertisingAllowed() || typeof window.oaiq !== 'function' || !result?.id) return;

  const user = await openAiPixelUser(customer);
  window.oaiq('init', { pixelId: OPENAI_ADS_PIXEL_ID, user });
  window.oaiq(
    'measure',
    'appointment_scheduled',
    {
      type: 'customer_action',
    },
    { event_id: openAiScheduleEventId(result.id) },
  );
}
