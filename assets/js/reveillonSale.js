// Estrutura usada apenas enquanto o mapa está publicado. Dados da edição vêm do portal.
export const saleMarkup = `
  <!-- Fotos: as mesmas do site principal (www.sirfisher.com.br), em AVIF/WebP/JPG. -->
  <header class="rv-hero">
    <picture class="rv-hero__bg">
      <source type="image/avif" srcset="https://www.sirfisher.com.br/assets/img/pordosol-800.avif 800w, https://www.sirfisher.com.br/assets/img/pordosol-1200.avif 1200w" sizes="100vw" />
      <source type="image/webp" srcset="https://www.sirfisher.com.br/assets/img/pordosol-800.webp 800w, https://www.sirfisher.com.br/assets/img/pordosol-1200.webp 1200w" sizes="100vw" />
      <img src="https://www.sirfisher.com.br/assets/img/pordosol-1200.jpg" srcset="https://www.sirfisher.com.br/assets/img/pordosol-800.jpg 800w, https://www.sirfisher.com.br/assets/img/pordosol-1200.jpg 1200w" sizes="100vw" width="1200" height="800" alt="Pôr do sol na Beira-Mar de Fortaleza, visto do Sir Fisher" fetchpriority="high" />
    </picture>
    <div class="container rv-hero__content">
      <!-- O JS confere a disponibilidade na primeira carga e a cada atualização do mapa. -->
      <h1 class="rv-hero__title">
        <span class="rv-hero__kicker" id="hero-kicker"></span>
        <span id="hero-title" aria-live="polite">Mapa das mesas</span>
      </h1>
      <p class="rv-hero__sub" id="hero-subtitle">Consulte a disponibilidade no mapa e confira a programação da festa.</p>
      <p class="rv-hero__when" id="hero-when"></p>
      <a href="#mapa" class="btn rv-cta" id="hero-cta">Ver mapa das mesas</a>
      <p class="rv-hero__avail hidden" id="hero-availability"></p>
    </div>
  </header>

  <main class="rv-main">
    <div id="load-error" class="container hidden">
      <div class="alert alert--danger">A consulta das mesas falhou. <a href="#mapa">Tente atualizar o mapa.</a></div>
    </div>

    <!-- A noite: 4 momentos. Títulos e textos editáveis em Configurar → Textos (moments). -->
    <section class="rv-section" id="experiencia">
      <div class="container rv-wide">
        <p class="rv-eyebrow">A noite</p>
        <h2 class="rv-h2" id="experience-title">Uma virada para lembrar</h2>
        <p class="rv-lead" id="intro"></p>
        <div class="rv-moments">
          <figure class="rv-moment">
            <picture>
              <source type="image/avif" srcset="https://www.sirfisher.com.br/assets/img/mesa-cheia-vista-mar-sir-fisher-440.avif 440w, https://www.sirfisher.com.br/assets/img/mesa-cheia-vista-mar-sir-fisher-660.avif 660w" sizes="(min-width: 900px) 260px, 78vw" />
              <source type="image/webp" srcset="https://www.sirfisher.com.br/assets/img/mesa-cheia-vista-mar-sir-fisher-440.webp 440w, https://www.sirfisher.com.br/assets/img/mesa-cheia-vista-mar-sir-fisher-660.webp 660w" sizes="(min-width: 900px) 260px, 78vw" />
              <img src="https://www.sirfisher.com.br/assets/img/mesa-cheia-vista-mar-sir-fisher-660.jpg" width="660" height="825" loading="lazy" alt="Mesa com vista para o mar no Sir Fisher" />
            </picture>
            <figcaption><strong class="js-moment-title">De frente para o mar</strong><span class="js-moment-text">Mesas à beira da praia: é só descer a escada e você está na areia.</span></figcaption>
          </figure>
          <figure class="rv-moment">
            <picture>
              <source type="image/avif" srcset="https://www.sirfisher.com.br/assets/img/prato-800.avif 800w" sizes="(min-width: 900px) 260px, 78vw" />
              <source type="image/webp" srcset="https://www.sirfisher.com.br/assets/img/prato-800.webp 800w" sizes="(min-width: 900px) 260px, 78vw" />
              <img src="https://www.sirfisher.com.br/assets/img/prato-800.jpg" width="800" height="640" loading="lazy" alt="Fish and chips do Sir Fisher" />
            </picture>
            <figcaption><strong class="js-moment-title">O cardápio do Sir Fisher</strong><span class="js-moment-text">Peixes, camarões e petiscos da casa, servidos a noite toda.</span></figcaption>
          </figure>
          <!-- Quadro sem legenda do reel do Réveillon 2025 (Instagram, dez/2025), sem o letreiro do hotel ao fundo, restaurado com IA (Gemini). -->
          <figure class="rv-moment">
            <picture>
              <source type="image/avif" srcset="./assets/img/festa-reveillon-sir-fisher-440.avif?v=2 440w, ./assets/img/festa-reveillon-sir-fisher-660.avif?v=2 660w" sizes="(min-width: 900px) 260px, 78vw" />
              <source type="image/webp" srcset="./assets/img/festa-reveillon-sir-fisher-440.webp?v=2 440w, ./assets/img/festa-reveillon-sir-fisher-660.webp?v=2 660w" sizes="(min-width: 900px) 260px, 78vw" />
              <img src="./assets/img/festa-reveillon-sir-fisher-660.jpg?v=2" width="660" height="825" loading="lazy" alt="Clientes dançando no Réveillon do Sir Fisher" />
            </picture>
            <figcaption><strong class="js-moment-title">DJ e cantor ao vivo</strong><span class="js-moment-text">Música para brindar com quem você gosta.</span><small class="rv-moment__credit">Foto do Réveillon 2025 no Sir Fisher</small></figcaption>
          </figure>
          <!-- Montagem: a foto do pôr do sol do site levada para a noite, com fogos desenhados e finalizada com IA (Gemini). Trocar por foto real da virada quando houver. -->
          <figure class="rv-moment">
            <picture>
              <source type="image/avif" srcset="./assets/img/fogos-orla-reveillon-sir-fisher-440.avif?v=4 440w, ./assets/img/fogos-orla-reveillon-sir-fisher-660.avif?v=4 660w" sizes="(min-width: 900px) 260px, 78vw" />
              <source type="image/webp" srcset="./assets/img/fogos-orla-reveillon-sir-fisher-440.webp?v=4 440w, ./assets/img/fogos-orla-reveillon-sir-fisher-660.webp?v=4 660w" sizes="(min-width: 900px) 260px, 78vw" />
              <img src="./assets/img/fogos-orla-reveillon-sir-fisher-660.jpg?v=4" width="660" height="825" loading="lazy" alt="Ilustração dos fogos sobre os prédios da Beira-Mar, a partir de uma foto do Sir Fisher" />
            </picture>
            <figcaption><strong class="js-moment-title">Os fogos de toda a orla</strong><span class="js-moment-text">À meia-noite, a queima oficial do Aterro e as de vários clubes e hotéis da Beira-Mar, todas à vista.</span><small class="rv-moment__credit">Imagem ilustrativa (montagem sobre foto do local)</small></figcaption>
          </figure>
        </div>
        <p class="rv-proof hidden" id="proof-line"></p>
      </div>
    </section>

    <section class="rv-section rv-section--tint" id="evento">
      <div class="container">
        <p class="rv-eyebrow">O que está incluso</p>
        <h2 class="rv-h2" id="included-title">Incluso em todas as mesas</h2>
        <ul class="rv-included" id="included-list"></ul>
        <p class="rv-small text-soft" id="menu-note"></p>
        <a class="rv-link" id="menu-link" target="_blank" rel="noopener" href="https://www.sirfisher.com.br/">Ver o cardápio →</a>
        <ul class="rv-facts">
          <li><span class="rv-facts__label">Quando</span><div><strong id="fact-date"></strong><span id="fact-time" class="text-soft"></span></div></li>
          <li><span class="rv-facts__label">Onde</span><div><strong id="fact-venue">Sir Fisher</strong><a id="fact-address" class="text-soft" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&amp;query=Av.%20Beira%20Mar%2C%203421%20%E2%80%94%20Meireles%2C%20Fortaleza%2FCE">Av. Beira Mar, 3421 — Meireles, Fortaleza/CE</a></div></li>
        </ul>
      </div>
    </section>

    <section class="rv-section" id="mesas">
      <div class="container rv-wide">
        <p class="rv-eyebrow">As mesas</p>
        <h2 class="rv-h2">Tipos de mesa e consumação</h2>
        <div class="rv-types" id="types-cards"></div>
      </div>
    </section>

    <section class="section container" id="mapa">
      <h2 class="rv-h2 text-center" id="map-title">Mapa das mesas</h2>
      <div class="card rv-map-card">
        <div class="rv-legend" id="legend-types"></div>
        <div class="rv-legend rv-legend--states">
          <span class="rv-chip rv-chip--livre">Livre</span>
          <span class="rv-chip rv-chip--negociacao">Em negociação</span>
          <span class="rv-chip rv-chip--reservada">Reservada</span>
        </div>
        <p class="hint rv-map-scroll-hint">Use dois dedos ou os botões − / + para aproximar o mapa.</p>
        <div class="rv-map-frame">
          <div class="rv-map-wrap">
            <svg id="rv-map" class="rv-map" role="group" aria-label="Mapa das mesas"></svg>
          </div>
          <button type="button" class="rv-sold-out" id="map-sold-out" hidden></button>
          <div class="rv-zoom">
            <button type="button" data-zoom="out" aria-label="Afastar o mapa">−</button>
            <button type="button" data-zoom="in" aria-label="Aproximar o mapa">+</button>
          </div>
        </div>
        <div class="text-center">
          <button type="button" id="map-toggle" aria-controls="map-sold-out" hidden>Ver os números das mesas</button>
        </div>
        <p class="hint text-center" id="map-hint">Ative o JavaScript para consultar o mapa atualizado.</p>
        <div class="text-center">
          <p id="map-status" class="hint" role="status"></p>
          <button type="button" class="btn btn--outline btn--sm" id="map-refresh" hidden>Atualizar mapa</button>
        </div>
        <p class="text-center hidden" id="my-booking"><a href="#sucesso" id="my-booking-link">Ver minha pré-reserva</a></p>
        <div class="alert alert--info rv-small hidden" id="group-note"></div>
        <div id="closed-notice" class="alert alert--info hidden">
          <span id="closed-text"></span>
          <a class="btn btn--whatsapp" id="closed-whatsapp" href="#" target="_blank" rel="noopener" style="margin-top:10px;">Falar no WhatsApp</a>
        </div>
      </div>
    </section>

    <section class="section container hidden" id="mesa">
      <div class="card" id="table-panel">
        <div class="rv-table-head">
          <span class="rv-dot" id="tp-dot"></span>
          <div>
            <h2 class="section-title" id="tp-title" style="margin:0;">Mesa</h2>
            <p class="text-soft rv-small" id="tp-desc" style="margin:0;"></p>
          </div>
          <button type="button" class="rv-close" id="tp-close" aria-label="Fechar">×</button>
        </div>

        <ul class="summary-list rv-table-facts" id="tp-facts"></ul>

        <h3 class="rv-subtitle">Quantas pessoas?</h3>
        <div class="rv-stepper" data-field="adults">
          <div><strong>Adultos</strong><span class="hint" id="adults-hint"></span></div>
          <div class="rv-stepper__ctrl">
            <button type="button" data-step="-1" aria-label="Menos adultos">−</button>
            <output id="adults">0</output>
            <button type="button" data-step="1" aria-label="Mais adultos">+</button>
          </div>
        </div>
        <div class="rv-stepper" data-field="children">
          <div><strong>Crianças até <span class="js-child-age"></span> anos</strong><span class="hint" id="children-hint"></span></div>
          <div class="rv-stepper__ctrl">
            <button type="button" data-step="-1" aria-label="Menos crianças">−</button>
            <output id="children">0</output>
            <button type="button" data-step="1" aria-label="Mais crianças">+</button>
          </div>
        </div>
        <div class="rv-stepper" data-field="infants">
          <div><strong>Crianças de colo</strong><span class="hint"></span></div>
          <div class="rv-stepper__ctrl">
            <button type="button" data-step="-1" aria-label="Menos crianças de colo">−</button>
            <output id="infants">0</output>
            <button type="button" data-step="1" aria-label="Mais crianças de colo">+</button>
          </div>
        </div>

        <div id="sim-message" class="alert alert--danger hidden" role="alert"></div>

        <p class="alert alert--info rv-small hidden" id="fixed-note" aria-live="polite"></p>

        <div class="rv-sim" id="sim-box" aria-live="polite">
          <ul class="summary-list" id="sim-lines"></ul>
          <div class="rv-sim__total">
            <div><span>Total</span><strong id="sim-total">—</strong></div>
            <div class="rv-sim__pix"><span id="sim-pix-label">No Pix</span><strong id="sim-total-pix">—</strong></div>
          </div>
          <ul class="summary-list rv-sim__plan" id="sim-plan"></ul>
          <p class="alert alert--info rv-small hidden" id="balance-notice"></p>
        </div>

        <form id="rv-form" novalidate>
          <div class="form-field hp-field" aria-hidden="true">
            <label for="website">Não preencha este campo</label>
            <input type="text" id="website" name="website" tabindex="-1" autocomplete="off" />
          </div>
          <h3 class="rv-subtitle">Seus dados</h3>
          <div class="form-field">
            <label for="name">Nome do responsável</label>
            <input type="text" id="name" maxlength="120" required autocomplete="name" />
          </div>
          <div class="form-row form-row--split">
            <div class="form-field">
              <label for="phone">WhatsApp</label>
              <input type="tel" id="phone" maxlength="20" required autocomplete="tel" inputmode="tel" placeholder="(85) 99999-9999" />
            </div>
            <div class="form-field">
              <label for="email">E-mail</label>
              <input type="email" id="email" maxlength="160" required autocomplete="email" />
            </div>
          </div>
          <div class="form-field">
            <label for="notes">Observações (opcional)</label>
            <textarea id="notes" maxlength="500" placeholder="Aniversário, cadeirinha para bebê, alguma necessidade especial…"></textarea>
          </div>

          <div class="form-field checkbox-field">
            <input type="checkbox" id="accept_terms" required />
            <label for="accept_terms">Li e aceito os <a href="#" class="js-open-terms">termos do evento</a>.</label>
          </div>
          <div class="form-field checkbox-field">
            <input type="checkbox" id="marketing_opt_in" />
            <label for="marketing_opt_in">Quero receber promoções e novidades do cardápio. Posso sair da lista quando quiser.</label>
          </div>

          <div id="form-alert-area"></div>
          <button type="submit" id="submit-btn" class="btn btn--primary">Fazer pré-reserva</button>
          <p class="hint text-center" id="guarantee-inline"></p>
        </form>
      </div>
    </section>

    <section class="section container hidden" id="sucesso">
      <div class="card text-center" id="success-panel">
        <h2 class="section-title" id="success-title">Pré-reserva feita!</h2>
        <div class="success-code" id="success-code"></div>
        <p id="success-note"></p>
        <ul class="summary-list rv-left" id="success-summary"></ul>

        <div class="rv-pix" id="pix-box">
          <p class="rv-pix__label">Chave Pix <span id="pix-type"></span></p>
          <p class="rv-pix__key" id="pix-key"></p>
          <p class="text-soft rv-small" id="pix-holder"></p>
          <button type="button" class="btn btn--outline btn--sm" id="pix-copy">Copiar chave</button>
        </div>
        <p class="alert alert--info hidden" id="no-pix"></p>

        <div class="alert alert--info rv-left" id="success-deadline"></div>
        <div class="stack">
          <a id="success-whatsapp" class="btn btn--whatsapp" href="#" target="_blank" rel="noopener">Enviar comprovante pelo WhatsApp</a>
          <a id="success-help" class="btn btn--outline" href="#" target="_blank" rel="noopener">Tirar dúvidas pelo WhatsApp</a>
          <button type="button" class="btn btn--outline" id="success-back">Ver o mapa</button>
        </div>
      </div>
    </section>

    <section class="rv-section" id="duvidas">
      <div class="container">
        <p class="rv-eyebrow">Dúvidas</p>
        <h2 class="rv-h2">Perguntas frequentes</h2>
        <div class="rv-faq" id="faq-list"></div>
        <button type="button" class="rv-link js-open-terms">Ler os termos completos →</button>
      </div>
    </section>

    <section class="rv-final" id="final">
      <picture class="rv-final__bg">
        <source type="image/avif" srcset="https://www.sirfisher.com.br/assets/img/pordosol-800.avif" />
        <source type="image/webp" srcset="https://www.sirfisher.com.br/assets/img/pordosol-800.webp" />
        <img src="https://www.sirfisher.com.br/assets/img/pordosol-800.jpg" width="800" height="534" loading="lazy" alt="" />
      </picture>
      <div class="container rv-final__content">
        <h2 class="rv-h2" id="final-title">Já reservou sua mesa?</h2>
        <p id="final-subtitle">Confira o horário, o endereço e o que está incluso na sua reserva.</p>
        <a href="#evento" class="btn rv-cta" id="final-cta">Ver detalhes da festa</a>
        <p><a id="final-whatsapp" href="https://wa.me/5585988544274" target="_blank" rel="noopener">Prefere conversar? Fale com a gente no WhatsApp</a></p>
      </div>
    </section>
  </main>

  <a href="#mapa" class="rv-sticky" id="sticky-cta" aria-hidden="true" tabindex="-1">Ver mapa das mesas</a>

  <dialog id="terms-dialog" class="rv-dialog">
    <div class="rv-dialog__head">
      <strong>Termos do evento</strong>
      <button type="button" class="rv-close" id="terms-close" aria-label="Fechar">×</button>
    </div>
    <div class="rv-dialog__body" id="terms-body"></div>
  </dialog>
`;
