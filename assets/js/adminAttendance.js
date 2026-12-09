import { supabase } from './supabaseClient.js';
import { qs, qsa, addDaysISO, formatDateBR, formatTimeBR } from './utils.js';

export function isUnrecordedAttendance(reservation) {
  return reservation.status === 'confirmada' && reservation.reservation_date < addDaysISO(-7);
}

// Uma página reaberta pelo histórico também precisa conferir as baixas.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) window.location.reload();
});

export function requireAttendanceReview() {
  const mount = qs('#attendance-review');
  const page = qs('#attendance-protected');
  const review = document.createElement('dialog');
  review.className = 'modal attendance-dialog';
  review.setAttribute('aria-labelledby', 'attendance-title');
  review.innerHTML = `
    <div class="attendance-header">
      <h2 class="attendance-title" id="attendance-title" tabindex="-1">Registrar comparecimento</h2>
      <button class="attendance-exit" id="attendance-exit" type="button">Sair</button>
    </div>
    <p class="text-soft" id="attendance-summary" role="status">Verificando pendências…</p>
    <div id="attendance-error" role="alert"></div>
    <div id="attendance-rows"></div>
    <button class="btn btn--outline hidden" id="attendance-retry" type="button">Tentar novamente</button>
  `;
  // Remove a coluna usada pela revisão nas versões anteriores do painel.
  mount.classList.remove('main');
  mount.replaceChildren(review);
  page.inert = true;
  page.hidden = false;
  review.addEventListener('cancel', (event) => event.preventDefault());
  qs('#attendance-exit', review).addEventListener('click', () => qs('#sidebar-logout-btn').click());

  const title = qs('#attendance-title', review);
  const summary = qs('#attendance-summary', review);
  const errorBox = qs('#attendance-error', review);
  const list = qs('#attendance-rows', review);
  const retry = qs('#attendance-retry', review);

  return new Promise((resolve) => {
    async function refresh() {
      retry.classList.add('hidden');
      errorBox.textContent = '';
      summary.textContent = 'Verificando pendências…';
      list.replaceChildren();
      const { data, count, error } = await supabase
        .from('app_reservas_comparecimento_pendente')
        .select('id, public_code, reservation_date, reservation_time, customer_name_snapshot, party_size', { count: 'exact' })
        .order('reservation_date')
        .order('reservation_time')
        .order('id')
        .limit(1);

      if (error) {
        summary.textContent = 'Não foi possível consultar as reservas pendentes.';
        retry.classList.remove('hidden');
        if (!review.open) review.showModal();
        retry.focus();
        return;
      }

      if (!data.length) {
        if (review.open) review.close();
        page.inert = false;
        resolve();
        return;
      }

      const pending = count === 1 ? '1 reserva pendente' : `${count.toLocaleString('pt-BR')} reservas pendentes`;
      summary.textContent = pending;
      list.replaceChildren(attendanceRow(data[0], saveOutcome));
      if (!review.open) review.showModal();
      title.focus();
    }

    async function saveOutcome(id, button, note) {
      const controls = qsa('button, textarea', list);
      controls.forEach((item) => { item.disabled = true; });
      errorBox.textContent = '';

      const { error } = await supabase.rpc('fn_registrar_comparecimento_pendente', {
        p_reservation_id: id,
        p_outcome: button.dataset.outcome,
        p_note: note.trim() || null,
      });

      if (error) {
        errorBox.textContent = 'Não foi possível salvar a resposta. Tente novamente.';
        controls.forEach((item) => { item.disabled = false; });
        button.focus();
        return;
      }

      await refresh();
    }

    retry.addEventListener('click', refresh);
    refresh();
  });
}

function attendanceRow(reservation, saveOutcome) {
  const row = document.createElement('div');
  row.className = 'attendance-row';
  row.innerHTML = `
    <div>
      <strong data-name></strong>
      <div class="text-soft" data-details></div>
    </div>
    <div class="form-field">
      <label for="attendance-note">O que aconteceu? <span class="text-soft">(opcional)</span></label>
      <textarea id="attendance-note" maxlength="500" rows="2" placeholder="Ex.: o cliente avisou que não viria."></textarea>
    </div>
    <div class="attendance-choices">
      <button class="btn btn--outline" type="button" data-outcome="compareceu">Compareceu</button>
      <button class="btn btn--outline" type="button" data-outcome="no_show">Não compareceu</button>
    </div>
  `;
  qs('[data-name]', row).textContent = reservation.customer_name_snapshot;
  qs('[data-details]', row).textContent = [
    reservation.public_code,
    formatDateBR(reservation.reservation_date) + ' às ' + formatTimeBR(reservation.reservation_time),
    reservation.party_size + (reservation.party_size === 1 ? ' pessoa' : ' pessoas'),
  ].join(' · ');
  const note = qs('#attendance-note', row);
  qsa('button', row).forEach((button) => {
    button.addEventListener('click', () => saveOutcome(reservation.id, button, note.value));
  });
  return row;
}
