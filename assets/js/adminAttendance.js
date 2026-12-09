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
    <h2 class="attendance-title" id="attendance-title" tabindex="-1">Registrar comparecimento</h2>
    <p class="attendance-summary text-soft" id="attendance-summary" role="status">Verificando pendências…</p>
    <div id="attendance-error" role="alert"></div>
    <div id="attendance-rows"></div>
    <button class="btn btn--outline hidden" id="attendance-retry" type="button">Tentar novamente</button>
    <button class="attendance-postpone" id="attendance-postpone" type="button">Responder depois</button>
  `;
  // Remove a coluna usada pela revisão nas versões anteriores do painel.
  mount.classList.remove('main');
  mount.replaceChildren(review);
  page.inert = true;
  page.hidden = false;
  review.addEventListener('cancel', (event) => event.preventDefault());

  const title = qs('#attendance-title', review);
  const summary = qs('#attendance-summary', review);
  const errorBox = qs('#attendance-error', review);
  const list = qs('#attendance-rows', review);
  const retry = qs('#attendance-retry', review);
  const postpone = qs('#attendance-postpone', review);

  const reminder = document.createElement('div');
  reminder.className = 'attendance-reminder';
  reminder.hidden = true;
  reminder.innerHTML = `
    <span role="status"></span>
    <button class="btn btn--outline" type="button">Revisar comparecimentos</button>
  `;
  qs('.page-header', page).after(reminder);
  const reminderLabel = qs('[role="status"]', reminder);
  const resume = qs('button', reminder);
  let pendingCount = null;
  let reminderRequest;

  return new Promise((resolve) => {
    function updateReminderLabel() {
      if (pendingCount === null) {
        reminderLabel.textContent = 'Comparecimentos a revisar';
        return;
      }
      reminderLabel.textContent = pendingCount === 1
        ? '1 comparecimento pendente'
        : `${pendingCount.toLocaleString('pt-BR')} comparecimentos pendentes`;
    }

    async function refreshReminder() {
      if (reminder.hidden) return;
      reminderRequest?.abort();
      reminderRequest = new AbortController();
      const { signal } = reminderRequest;
      const { count, error } = await supabase
        .from('app_reservas_comparecimento_pendente')
        .select('id', { head: true, count: 'exact' })
        .abortSignal(signal);
      if (signal.aborted || reminder.hidden || error) return;
      pendingCount = count;
      reminder.hidden = count === 0;
      if (count !== 0) updateReminderLabel();
    }

    function unlock(deferred = false) {
      if (review.open) review.close();
      page.inert = false;
      reminder.hidden = !deferred;
      if (deferred) {
        updateReminderLabel();
        resume.focus();
      }
      resolve(refreshReminder);
    }

    async function refresh() {
      postpone.disabled = true;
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
      postpone.disabled = false;

      if (error) {
        pendingCount = null;
        summary.textContent = 'Não foi possível consultar as reservas pendentes.';
        retry.classList.remove('hidden');
        if (!review.open) review.showModal();
        retry.focus();
        return;
      }

      if (!data.length) {
        pendingCount = 0;
        unlock();
        return;
      }

      pendingCount = count ?? data.length;
      const pending = pendingCount === 1 ? '1 reserva pendente' : `${pendingCount.toLocaleString('pt-BR')} reservas pendentes`;
      summary.textContent = pending;
      list.replaceChildren(attendanceRow(data[0], saveOutcome));
      if (!review.open) review.showModal();
      title.focus();
    }

    async function saveOutcome(id, button) {
      const choices = qsa('button', list);
      choices.forEach((item) => { item.disabled = true; });
      postpone.disabled = true;
      errorBox.textContent = '';

      const { error } = await supabase.rpc('fn_registrar_comparecimento_pendente', {
        p_reservation_id: id,
        p_outcome: button.dataset.outcome,
      });

      if (error) {
        errorBox.textContent = 'Não foi possível salvar a resposta. Tente novamente.';
        choices.forEach((item) => { item.disabled = false; });
        postpone.disabled = false;
        button.focus();
        return;
      }

      await refresh();
    }

    retry.addEventListener('click', refresh);
    postpone.addEventListener('click', () => unlock(true));
    resume.addEventListener('click', () => {
      reminderRequest?.abort();
      reminder.hidden = true;
      page.inert = true;
      review.showModal();
      title.focus();
      refresh();
    });
    refresh();
  });
}

function attendanceRow(reservation, saveOutcome) {
  const row = document.createElement('div');
  row.className = 'attendance-row';
  row.innerHTML = `
    <div>
      <h3 class="attendance-name" data-name></h3>
      <span class="attendance-code text-soft" data-code></span>
    </div>
    <dl class="attendance-details">
      <div>
        <dt>Data e horário</dt>
        <dd data-date></dd>
      </div>
      <div>
        <dt>Pessoas</dt>
        <dd data-party-size></dd>
      </div>
    </dl>
    <div class="attendance-choices">
      <button class="btn btn--outline" type="button" data-outcome="compareceu">Compareceu</button>
      <button class="btn btn--outline" type="button" data-outcome="no_show">Não compareceu</button>
    </div>
  `;
  qs('[data-name]', row).textContent = reservation.customer_name_snapshot;
  qs('[data-code]', row).textContent = reservation.public_code;
  qs('[data-date]', row).textContent = formatDateBR(reservation.reservation_date) + ' às ' + formatTimeBR(reservation.reservation_time);
  qs('[data-party-size]', row).textContent = reservation.party_size;
  qsa('button', row).forEach((button) => {
    button.addEventListener('click', () => saveOutcome(reservation.id, button));
  });
  return row;
}
