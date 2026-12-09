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
  const review = qs('#attendance-review');
  const page = qs('#attendance-protected');
  review.innerHTML = `
    <div class="card">
      <h1 class="attendance-title">Registrar comparecimento</h1>
      <p class="text-soft" id="attendance-summary" role="status">Verificando pendências…</p>
      <div id="attendance-error" role="alert"></div>
      <div id="attendance-rows"></div>
      <button class="btn btn--outline hidden" id="attendance-retry" type="button">Tentar novamente</button>
    </div>
  `;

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
        .limit(20);

      if (error) {
        summary.textContent = 'Não foi possível consultar as reservas pendentes.';
        retry.classList.remove('hidden');
        retry.focus();
        return;
      }

      if (!data.length) {
        review.hidden = true;
        page.hidden = false;
        resolve();
        return;
      }

      const pending = count === 1 ? '1 reserva pendente' : `${count.toLocaleString('pt-BR')} reservas pendentes`;
      summary.textContent = `${pending}. Registre o comparecimento para acessar as reservas de hoje.`;
      list.replaceChildren(...data.map((reservation) => attendanceRow(reservation, saveOutcome)));
    }

    async function saveOutcome(id, outcome, button) {
      const buttons = qsa('button', list);
      buttons.forEach((item) => { item.disabled = true; });
      errorBox.textContent = '';

      const { error } = await supabase.rpc('fn_registrar_comparecimento_pendente', {
        p_reservation_id: id,
        p_outcome: outcome,
      });

      if (error) {
        errorBox.textContent = 'Não foi possível salvar a resposta. Tente novamente.';
        buttons.forEach((item) => { item.disabled = false; });
        button.focus();
        return;
      }

      await refresh();
      qs('button', list)?.focus();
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
    <div class="attendance-choices">
      <button class="btn btn--primary" type="button" data-outcome="compareceu">Compareceu</button>
      <button class="btn btn--outline" type="button" data-outcome="no_show">Não compareceu</button>
    </div>
  `;
  qs('[data-name]', row).textContent = reservation.customer_name_snapshot;
  qs('[data-details]', row).textContent = [
    reservation.public_code,
    formatDateBR(reservation.reservation_date) + ' às ' + formatTimeBR(reservation.reservation_time),
    reservation.party_size + (reservation.party_size === 1 ? ' pessoa' : ' pessoas'),
  ].join(' · ');
  qsa('button', row).forEach((button) => {
    button.addEventListener('click', () => saveOutcome(reservation.id, button.dataset.outcome, button));
  });
  return row;
}
