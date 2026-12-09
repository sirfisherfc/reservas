import { supabase } from './supabaseClient.js';
import { requireStaff, mountLayout } from './adminGuard.js';
import { isUnrecordedAttendance, requireAttendanceReview } from './adminAttendance.js?v=20261209e';
import { fetchAvailableSlots } from './availability.js';
import {
  qs, qsa, todayISO, addDaysISO, formatDateBR, formatTimeBR, formatDateTimeBR,
  statusLabel, showToast, toCSV, downloadTextFile, setLoading, maskPhoneBR,
  getQueryParam, formatDateLong,
} from './utils.js';

let appUser = null;
let refreshPendingAttendance;
let pageRows = [];
let currentRange = 'today';
let filterDebounceTimer;
let nrDebounceTimer;

// Atalhos exibidos no select. Nao e um teto: acima disso o admin escolhe
// "digitar" e informa qualquer quantidade (reservas de varias mesas).
const PARTY_SHORTCUTS = 20;
const CUSTOM_TIME = '__custom';
const PAGE_SIZE = 20;
const MIN_RESERVATION_DATE = '0001-01-01';
const MAX_RESERVATION_DATE = '9999-12-31';
const RESERVATION_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
let currentPage = 1;
let totalPages = 0;
let sortField = 'reservation_date';
let sortAscending = true;
let reservationsRequest;

const STATUS_ACTIONS = [
  { status: 'compareceu', label: 'Compareceu' },
  { status: 'no_show', label: 'Não compareceu' },
  { status: 'desistiu', label: 'Desistiu' },
  { status: 'cancelada_restaurante', label: 'Cancelar (restaurante)' },
];

const TERMINAL_STATUSES = ['cancelada_cliente', 'cancelada_restaurante', 'compareceu', 'no_show', 'desistiu', 'recusada'];

// Admin altera qualquer status para qualquer outro, inclusive reabrindo uma
// reserva já encerrada — é a rede de segurança para corrigir marcação errada.
// O operador continua limitado a STATUS_ACTIONS a partir de uma reserva ativa.
// 'cancelada_cliente' fica fora da lista: esse status só nasce do próprio
// cliente, pelo link de cancelamento, e fn_update_reservation_status o recusa.
const ADMIN_STATUS_OPTIONS = ['confirmada', 'compareceu', 'no_show', 'desistiu', 'cancelada_restaurante', 'recusada'];

function canEditAnyStatus() {
  return appUser?.role === 'admin';
}

function statusTargetsFor(currentStatus) {
  if (!canEditAnyStatus()) return STATUS_ACTIONS;
  return ADMIN_STATUS_OPTIONS
    .filter((status) => status !== currentStatus)
    .map((status) => ({ status, label: statusLabel(status) }));
}

async function init() {
  appUser = await requireStaff({ adminOnly: false });
  if (!appUser) return;
  await mountLayout(appUser, 'reservas');
  refreshPendingAttendance = await requireAttendanceReview();

  if (appUser.role !== 'admin') {
    qs('#export-csv-btn').classList.add('hidden');
  }

  wireFilters();
  applyDateFromQuery();
  updateSortHeaders();
  qs('#new-reservation-btn').addEventListener('click', openNewReservationModal);
  qs('#export-csv-btn').addEventListener('click', exportCSV);
  qs('#previous-page-btn').addEventListener('click', () => changePage(-1));
  qs('#next-page-btn').addEventListener('click', () => changePage(1));

  await loadReservations();
}

// Entrada vinda do calendário do dashboard (reservas.html?date=AAAA-MM-DD).
// getDateRange() já dá prioridade ao #filter-date, então basta preencher o campo
// e desmarcar os atalhos de período para a tela não parecer estar em "Hoje".
function applyDateFromQuery() {
  const date = getQueryParam('date');
  if (!date || !RESERVATION_DATE_PATTERN.test(date)) return;

  qs('#filter-date').value = date;
  qsa('#range-chips .chip').forEach((chip) => chip.classList.remove('is-active'));
}

function wireFilters() {
  qsa('#range-chips .chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      qsa('#range-chips .chip').forEach((c) => c.classList.remove('is-active'));
      chip.classList.add('is-active');
      currentRange = chip.dataset.range;
      qs('#filter-date').value = '';
      setSort(currentRange === 'all' ? 'created_at' : 'reservation_date', currentRange !== 'all');
    });
  });

  qs('#filter-date').addEventListener('change', loadFirstPage);
  qs('#filter-status').addEventListener('change', loadFirstPage);
  qs('#filter-search').addEventListener('input', () => {
    clearTimeout(filterDebounceTimer);
    reservationsRequest?.abort();
    updatePagination(true);
    filterDebounceTimer = setTimeout(loadFirstPage, 200);
  });

  qsa('#reservations-head [data-sort]').forEach((button) => {
    button.addEventListener('click', () => {
      const field = button.dataset.sort;
      setSort(field, field === sortField ? !sortAscending : field !== 'created_at');
    });
  });
}

function setSort(field, ascending) {
  sortField = field;
  sortAscending = ascending;
  updateSortHeaders();
  loadFirstPage();
}

function updateSortHeaders() {
  qsa('#reservations-head [data-sort]').forEach((button) => {
    const active = button.dataset.sort === sortField;
    button.classList.toggle('is-active', active);
    qs('.th-sort__arrow', button).textContent = active ? (sortAscending ? '▲' : '▼') : '↕';
    if (active) {
      button.parentElement.setAttribute('aria-sort', sortAscending ? 'ascending' : 'descending');
    } else {
      button.parentElement.removeAttribute('aria-sort');
    }
  });
}

function loadFirstPage() {
  currentPage = 1;
  return loadReservations();
}

async function changePage(step) {
  const page = currentPage + step;
  if (page < 1 || page > totalPages) return;

  currentPage = page;
  if (await loadReservations()) {
    qs('#reservations-table').scrollIntoView({ block: 'start' });
  }
}

function updatePagination(loading, count = null) {
  qs('#reservations-pagination').classList.toggle('hidden', totalPages === 0);
  qs('#previous-page-btn').disabled = loading || currentPage <= 1;
  qs('#next-page-btn').disabled = loading || currentPage >= totalPages;
  qs('#export-csv-btn').disabled = loading || pageRows.length === 0;
  const total = count === null ? '' : `${count.toLocaleString('pt-BR')} ${count === 1 ? 'reserva encontrada' : 'reservas encontradas'}`;
  if (!loading) {
    qs('#reservations-page-label').textContent = totalPages ? `Página ${currentPage} de ${totalPages} · ${total}` : '';
  }
  qs('#reservations-result-count').textContent = total;
}

function getDateRange() {
  const customDate = qs('#filter-date').value;
  if (customDate) return { from: customDate, to: customDate };

  const today = todayISO();
  switch (currentRange) {
    case 'today': return { from: today, to: today };
    case 'tomorrow': { const t = addDaysISO(1); return { from: t, to: t }; }
    case 'next7': return { from: today, to: addDaysISO(6) };
    case 'all': return null;
    default: return { from: today, to: today };
  }
}

async function loadReservations() {
  clearTimeout(filterDebounceTimer);
  reservationsRequest?.abort();
  reservationsRequest = new AbortController();
  const { signal } = reservationsRequest;
  const tbody = qs('#reservations-tbody');
  pageRows = [];
  updatePagination(true);
  tbody.setAttribute('aria-busy', 'true');
  tbody.innerHTML = '<tr><td colspan="11" class="empty-state">Carregando…</td></tr>';
  qs('#reservations-alert').innerHTML = '';

  const range = getDateRange();
  const statusFilter = qs('#filter-status').value;
  const search = qs('#filter-search').value.trim();
  const offset = (currentPage - 1) * PAGE_SIZE;
  let query = supabase
    .from('app_reservas_lista')
    .select('id, public_code, reservation_date, reservation_time, party_size, status, source, openai_oppref, utm_source, utm_campaign, chatgpt_campaign_id, customer_name_snapshot, customer_phone_snapshot, customer_notes, created_at, origin_label', { count: 'exact' })
    .order(sortField, { ascending: sortAscending, nullsFirst: false });

  if (sortField === 'reservation_date') {
    query = query.order('reservation_time', { ascending: sortAscending });
  }
  if (sortField === 'reservation_time') {
    query = query.order('reservation_date', { ascending: sortAscending });
  }
  if (range) {
    query = query.gte('reservation_date', range.from).lte('reservation_date', range.to);
  }
  if (statusFilter) query = query.eq('status', statusFilter);
  if (search) {
    // PostgreSQL interpreta tudo após ***= como texto literal, inclusive pontuação.
    query = query.filter('search_text', 'imatch', '***=' + search);
  }

  const { data, error, count, status } = await query
    .order('id')
    .range(offset, offset + PAGE_SIZE - 1)
    .abortSignal(signal);
  if (signal.aborted) return false;

  // Se a lista diminuiu e a página deixou de existir, volta à primeira.
  if (currentPage > 1 && (status === 416 || (data && !data.length))) {
    return loadFirstPage();
  }

  tbody.removeAttribute('aria-busy');
  if (error) {
    qs('#reservations-alert').innerHTML = `<div class="alert alert--danger" role="alert">Erro ao carregar reservas: ${escapeHtml(error.message)}</div>`;
    tbody.innerHTML = '';
    totalPages = 0;
    updatePagination(false);
    return false;
  }

  pageRows = data || [];
  totalPages = Math.ceil(count / PAGE_SIZE);
  renderTable();
  updatePagination(false, count);
  return true;
}

function renderTable() {
  const tbody = qs('#reservations-tbody');
  if (!pageRows.length) {
    tbody.innerHTML = '<tr><td colspan="11" class="empty-state">Nenhuma reserva encontrada.</td></tr>';
    return;
  }

  tbody.innerHTML = pageRows.map((r) => `
    <tr>
      <td>${escapeHtml(r.public_code)}</td>
      <td>${formatDateBR(r.reservation_date)}</td>
      <td>${formatTimeBR(r.reservation_time)}</td>
      <td>${escapeHtml(r.customer_name_snapshot ?? '—')}</td>
      <td>${escapeHtml(r.customer_phone_snapshot ?? '—')}</td>
      <td class="notes-cell">${r.customer_notes ? escapeHtml(r.customer_notes) : '<span class="text-soft">—</span>'}</td>
      <td>${r.party_size}</td>
      <td>${renderStatusCell(r)}</td>
      <td>${escapeHtml(r.origin_label)}</td>
      <td>${formatDateTimeBR(r.created_at)}</td>
      <td><button class="btn btn--outline btn--sm" data-id="${r.id}" type="button">Ver</button></td>
    </tr>
  `).join('');

  qsa('#reservations-tbody button[data-id]').forEach((btn) => {
    btn.addEventListener('click', () => openDetailModal(btn.dataset.id));
  });

  qsa('#reservations-tbody select[data-status-select]').forEach((select) => {
    select.addEventListener('change', () => handleInlineStatusChange(select));
  });
}

function renderStatusCell(r) {
  if (TERMINAL_STATUSES.includes(r.status) && !canEditAnyStatus()) {
    return `<span class="badge badge--${r.status}">${statusLabel(r.status)}</span>`;
  }
  const unrecorded = isUnrecordedAttendance(r);
  const label = unrecorded ? 'Sem registro de presença' : statusLabel(r.status);
  const tone = unrecorded ? '' : ` status-select--${r.status}`;
  const options = [`<option value="${r.status}">${label}</option>`]
    .concat(statusTargetsFor(r.status).map((a) => `<option value="${a.status}">${a.label}</option>`))
    .join('');
  return `<select class="status-select${tone}" data-status-select data-id="${r.id}" data-current="${r.status}">${options}</select>`;
}

async function handleInlineStatusChange(select) {
  const id = select.dataset.id;
  const current = select.dataset.current;
  const newStatus = select.value;
  if (newStatus === current) return;

  if (!window.confirm(`Alterar status para "${statusLabel(newStatus)}"?`)) {
    select.value = current;
    return;
  }

  select.disabled = true;
  const ok = await changeStatus(id, newStatus);
  select.disabled = false;

  if (ok) {
    await loadReservations();
  } else {
    select.value = current;
  }
}

function escapeHtml(value) {
  const div = document.createElement('div');
  div.textContent = value ?? '';
  return div.innerHTML;
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/"/g, '&quot;');
}

function closeModal() {
  qs('#modal-mount').innerHTML = '';
}

function reservationDateField(id, { value = '', min = MIN_RESERVATION_DATE } = {}) {
  return `
    <div class="form-field">
      <label for="${id}">Data da reserva</label>
      <input type="date" id="${id}" value="${escapeAttr(value)}" min="${min}" max="${MAX_RESERVATION_DATE}"
             aria-describedby="${id}-hint" required />
      <div class="hint" id="${id}-hint"></div>
    </div>
  `;
}

function updateReservationDate(input) {
  input.setCustomValidity('');
  const { value, validity } = input;
  let error = '';
  if (validity.badInput || (value && (!RESERVATION_DATE_PATTERN.test(value) || validity.rangeOverflow))) {
    error = 'Informe uma data válida no formato DD/MM/AAAA, com quatro dígitos no ano.';
  } else if (validity.rangeUnderflow) {
    error = input.min === MIN_RESERVATION_DATE ? 'Informe um ano a partir de 0001.' : 'Escolha uma data a partir de hoje.';
  }
  input.setCustomValidity(error);
  input.setAttribute('aria-invalid', String(Boolean(error)));
  const date = error ? '' : value;
  qs(`#${input.id}-hint`).textContent = error || (date ? formatDateLong(date) : 'Selecione no calendário ou digite DD/MM/AAAA.');
  return date;
}

function bindReservationDate(id) {
  const input = qs(`#${id}`);
  input.addEventListener('input', () => updateReservationDate(input));
  updateReservationDate(input);
}

// --- Detalhe / mudança de status / observação interna ---

async function openDetailModal(id) {
  const currentRow = pageRows.find((row) => row.id === id);
  if (appUser.role === 'operator' && currentRow?.customer_name_snapshot === null) {
    renderRedactedReservation(currentRow);
    return;
  }

  const { data: res, error } = await supabase
    .from('reservations')
    .select('*')
    .eq('id', id)
    .single();

  if (error || !res) {
    if (appUser.role === 'operator' && error?.code === 'PGRST116') {
      const { data: summary } = await supabase
        .from('app_reservas_lista')
        .select('public_code, reservation_date, reservation_time, party_size, status, customer_name_snapshot, origin_label')
        .eq('id', id)
        .maybeSingle();
      if (summary?.customer_name_snapshot === null) {
        renderRedactedReservation(summary);
        return;
      }
    }
    showToast('Não foi possível carregar a reserva.', 'danger');
    return;
  }

  const { data: history } = await supabase
    .from('reservation_status_history')
    .select('old_status, new_status, changed_by_user_id, changed_by_type, note, created_at')
    .eq('reservation_id', id)
    .order('created_at', { ascending: false });

  const actorNames = await fetchActorNames([
    res.created_by_user_id,
    res.updated_by_user_id,
    ...(history || []).map((h) => h.changed_by_user_id),
  ]);

  renderDetailModal(res, history || [], actorNames);
}

function renderRedactedReservation(res) {
  qs('#modal-mount').innerHTML = `
    <div class="modal-backdrop" id="detail-backdrop">
      <div class="modal">
        <div class="modal__header">
          <h2 style="margin:0;">${escapeHtml(res.public_code)}</h2>
          <button class="modal__close" id="detail-close" type="button" aria-label="Fechar">&times;</button>
        </div>
        <p>${formatDateBR(res.reservation_date)} às ${formatTimeBR(res.reservation_time)} · ${res.party_size} pessoas</p>
        <p>${isUnrecordedAttendance(res) ? 'Sem registro de presença' : statusLabel(res.status)} · ${escapeHtml(res.origin_label)}</p>
        <p class="text-soft">Dados do cliente visíveis para administradores após sete dias.</p>
      </div>
    </div>
  `;
  qs('#detail-close').addEventListener('click', closeModal);
  qs('#detail-backdrop').addEventListener('click', (event) => {
    if (event.target.id === 'detail-backdrop') closeModal();
  });
  qs('#detail-close').focus();
}

// Resolve id -> nome dos usuarios que agiram na reserva. A policy
// app_users_select_self_or_admin so deixa o admin ler outros usuarios, entao
// para o operador nem consultamos: ele continua vendo so o papel ("admin",
// "operador"), sem nome. Trocar isso exige liberar id+name no RLS.
async function fetchActorNames(ids) {
  const map = new Map();
  if (appUser?.role !== 'admin') return map;

  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return map;

  const { data } = await supabase
    .from('app_users')
    .select('id, name')
    .in('id', unique);

  (data || []).forEach((u) => map.set(u.id, u.name));
  return map;
}

const ACTOR_TYPE_LABELS = {
  customer: 'pelo próprio cliente',
  system: 'pelo sistema',
  admin: 'admin',
  operator: 'operador',
};

// Nome do usuário quando temos (admin) ou, no fallback, só o papel.
function actorLabel(userId, actorType, actorNames) {
  const fallback = ACTOR_TYPE_LABELS[actorType] || actorType;
  if (!userId) return escapeHtml(fallback);
  const name = actorNames.get(userId);
  if (!name) return escapeHtml(fallback);
  return `${escapeHtml(name)} <span class="text-soft">(${escapeHtml(ACTOR_TYPE_LABELS[actorType] || actorType)})</span>`;
}

function creatorLabel(res, actorNames) {
  if (!res.created_by_user_id) {
    return res.source === 'admin'
      ? escapeHtml('pelo painel')
      : escapeHtml('pelo próprio cliente, no site');
  }
  const name = actorNames.get(res.created_by_user_id);
  return name
    ? `${escapeHtml(name)} <span class="text-soft">(pelo painel)</span>`
    : escapeHtml('por usuário do painel');
}

// updated_by_user_id é carimbado em TODO update (trg_reservations_updated_by),
// inclusive mudança de status — que já aparece no histórico. Só vale mostrar
// quando o último update foi depois da última mudança de status: aí foi uma
// edição de dados ou de observação interna, que hoje não gera histórico.
function editedAfterLastStatusChange(res, history) {
  if (!res.updated_by_user_id || !res.updated_at) return false;
  const lastStatusAt = history[0]?.created_at;
  if (!lastStatusAt) return new Date(res.updated_at) > new Date(res.created_at);
  return new Date(res.updated_at) - new Date(lastStatusAt) > 1000;
}

function renderDetailModal(res, history, actorNames = new Map()) {
  const mount = qs('#modal-mount');
  const isTerminal = TERMINAL_STATUSES.includes(res.status);
  const canChangeStatus = !isTerminal || canEditAnyStatus();
  const unrecorded = isUnrecordedAttendance(res);
  const badge = unrecorded ? 'badge' : `badge badge--${res.status}`;
  const label = unrecorded ? 'Sem registro de presença' : statusLabel(res.status);

  mount.innerHTML = `
    <div class="modal-backdrop" id="detail-backdrop">
      <div class="modal">
        <div class="modal__header">
          <div>
            <h2 style="margin:0;">${escapeHtml(res.public_code)}</h2>
            <span class="${badge}">${label}</span>
          </div>
          <button class="modal__close" id="detail-close" type="button">&times;</button>
        </div>

        ${appUser.role === 'admin' ? `
          <div class="form-grid mb-16">
            <div class="form-field"><label for="edit-name">Nome</label><input type="text" id="edit-name" value="${escapeAttr(res.customer_name_snapshot)}" maxlength="120" /></div>
            <div class="form-field"><label for="edit-phone">Telefone</label><input type="tel" id="edit-phone" value="${escapeAttr(res.customer_phone_snapshot)}" maxlength="20" /></div>
            <div class="form-field"><label for="edit-email">E-mail</label><input type="email" id="edit-email" value="${escapeAttr(res.customer_email_snapshot || '')}" maxlength="160" /></div>
            <div class="form-field"><label for="edit-party">Pessoas</label>${partyFieldMarkup('edit-party', 'edit-party-other', res.party_size)}</div>
            ${reservationDateField('edit-date', { value: res.reservation_date })}
            <div class="form-field"><label for="edit-time">Horário</label><input type="time" id="edit-time" value="${res.reservation_time.slice(0, 5)}" step="1800" /></div>
          </div>
          <div class="form-field">
            <label for="edit-customer-notes">Observação do cliente</label>
            <textarea id="edit-customer-notes" rows="2" maxlength="500">${escapeHtml(res.customer_notes || '')}</textarea>
          </div>
          <button class="btn btn--outline btn--sm mb-16" id="save-edit-btn" type="button">Salvar dados da reserva</button>
          <p class="hint" style="margin-top:-8px;">Edição direta não reconsulta a disponibilidade do horário — use com cuidado.</p>
        ` : `
          <p><strong>${escapeHtml(res.customer_name_snapshot)}</strong><br>
          ${escapeHtml(res.customer_phone_snapshot)} · ${escapeHtml(res.customer_email_snapshot || '')}</p>

          <p>${formatDateBR(res.reservation_date)} às ${formatTimeBR(res.reservation_time)} — ${res.party_size} pessoas</p>

          ${res.customer_notes ? `<p><strong>Observação do cliente:</strong><br>${escapeHtml(res.customer_notes)}</p>` : ''}
        `}

        <div class="form-field">
          <label for="internal-notes-input">Observação interna (não visível ao cliente)</label>
          <textarea id="internal-notes-input" rows="3">${escapeHtml(res.internal_notes || '')}</textarea>
          <button class="btn btn--outline btn--sm mt-16" id="save-notes-btn" type="button">Salvar observação</button>
        </div>

        ${canChangeStatus ? `
          <div class="mb-16">
            <label for="status-note-input">Alterar status — nota opcional</label>
            <input type="text" id="status-note-input" placeholder="Ex.: cliente avisou que chegaria atrasado" style="margin-bottom:10px;" />
            <div class="chip-group" id="status-actions"></div>
            ${isTerminal ? '<p class="hint">Esta reserva já está encerrada. Alterar o status agora fica registrado no histórico abaixo.</p>' : ''}
          </div>
        ` : '<p class="text-soft">Esta reserva está em um status final. Peça a um administrador para reabri-la.</p>'}

        <div>
          <label>Histórico</label>
          <ul class="history-list">
            ${editedAfterLastStatusChange(res, history) ? `
              <li class="text-soft">
                Dados editados por ${escapeHtml(actorNames.get(res.updated_by_user_id) || 'usuário do painel')}
                — ${formatDateTimeBR(res.updated_at)}
              </li>
            ` : ''}
            ${history.map((h) => `
              <li>
                <strong>${statusLabel(h.new_status)}</strong>${h.old_status ? ` <span class="text-soft">(era ${statusLabel(h.old_status)})</span>` : ''}
                <br>${actorLabel(h.changed_by_user_id, h.changed_by_type, actorNames)}
                — ${formatDateTimeBR(h.created_at)}
                ${h.note ? `<br><span class="text-soft history-note">${escapeHtml(h.note)}</span>` : ''}
              </li>
            `).join('')}
            <li>
              <strong>Reserva criada</strong>
              <br>${creatorLabel(res, actorNames)}
              — ${formatDateTimeBR(res.created_at)}
            </li>
          </ul>
        </div>
      </div>
    </div>
  `;

  qs('#detail-close').addEventListener('click', closeModal);
  qs('#detail-backdrop').addEventListener('click', (evt) => {
    if (evt.target.id === 'detail-backdrop') closeModal();
  });

  qs('#save-notes-btn').addEventListener('click', async () => {
    const btn = qs('#save-notes-btn');
    setLoading(btn, true, 'Salvando...');
    const notes = qs('#internal-notes-input').value.trim();
    const { error } = await supabase.rpc('fn_update_internal_notes', {
      p_reservation_id: res.id,
      p_internal_notes: notes || null,
    });
    setLoading(btn, false);
    showToast(error ? 'Erro ao salvar observação.' : 'Observação salva.', error ? 'danger' : 'info');
  });

  if (canChangeStatus) {
    const actionsEl = qs('#status-actions');
    actionsEl.innerHTML = statusTargetsFor(res.status)
      .map((a) => `<button class="chip" data-status="${a.status}" type="button">${a.label}</button>`).join('');
    qsa('#status-actions button').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const note = qs('#status-note-input')?.value.trim() || null;
        const ok = await changeStatus(res.id, btn.dataset.status, note);
        if (ok) {
          closeModal();
          await loadReservations();
        }
      });
    });
  }

  const saveEditBtn = qs('#save-edit-btn');
  if (saveEditBtn) {
    bindPartyField('edit-party', 'edit-party-other');
    bindReservationDate('edit-date');
    saveEditBtn.addEventListener('click', () => saveReservationEdit(res.id));
  }
}

async function saveReservationEdit(id) {
  const btn = qs('#save-edit-btn');
  const dateInput = qs('#edit-date');
  const date = updateReservationDate(dateInput);
  if (!dateInput.reportValidity()) return;
  const party = partyFieldValue('edit-party', 'edit-party-other');
  if (!party) {
    showToast('Informe a quantidade de pessoas.');
    return;
  }
  setLoading(btn, true, 'Salvando...');

  const { error } = await supabase.from('reservations').update({
    customer_name_snapshot: qs('#edit-name').value.trim(),
    customer_phone_snapshot: qs('#edit-phone').value.trim(),
    customer_email_snapshot: qs('#edit-email').value.trim() || null,
    party_size: party,
    reservation_date: date,
    reservation_time: qs('#edit-time').value,
    customer_notes: qs('#edit-customer-notes').value.trim() || null,
  }).eq('id', id);

  setLoading(btn, false);

  if (error) {
    showToast(`Erro ao salvar: ${error.message}`, 'danger');
    return;
  }

  showToast('Reserva atualizada.');
  void refreshPendingAttendance();
  closeModal();
  await loadReservations();
}

async function changeStatus(id, newStatus, note = null) {
  const { error } = await supabase.rpc('fn_update_reservation_status', {
    p_reservation_id: id,
    p_new_status: newStatus,
    p_note: note,
  });
  if (error) {
    showToast(`Erro ao alterar status: ${error.message}`, 'danger');
    return false;
  }

  if (newStatus === 'compareceu') {
    const { data, error: conversionError } = await supabase.functions.invoke('send-openai-ads-conversions');
    if (conversionError) {
      showToast('Comparecimento salvo. O evento de anúncios ficou pendente para reenvio.', 'info');
    } else if (data?.configured === false) {
      showToast('Comparecimento salvo. A medição do ChatGPT Ads ainda não está configurada.', 'info');
    } else if (data?.failed) {
      showToast('Comparecimento salvo. O evento de anúncios ficou pendente para nova tentativa.', 'info');
    }
  }

  showToast('Status atualizado.');
  void refreshPendingAttendance();
  return true;
}

// Quantidade de pessoas: select nativo (no iPhone o teclado numerico costuma nao
// abrir dentro do modal) com escape para digitar valores acima dos atalhos.
function partyFieldMarkup(selectId, inputId, current) {
  const isOther = Number.isFinite(current) && current > PARTY_SHORTCUTS;
  const options = Array.from({ length: PARTY_SHORTCUTS }, (_, i) => i + 1)
    .map((n) => `<option value="${n}"${n === current ? ' selected' : ''}>${n}</option>`)
    .join('');
  return `
    <select id="${selectId}">
      ${Number.isFinite(current) ? '' : '<option value="">Selecione…</option>'}
      ${options}
      <option value="other"${isOther ? ' selected' : ''}>Mais de ${PARTY_SHORTCUTS} (digitar)</option>
    </select>
    <input type="number" id="${inputId}" min="1" step="1" inputmode="numeric"
      placeholder="Quantas pessoas?" style="margin-top:8px;"
      value="${isOther ? current : ''}"${isOther ? '' : ' hidden'} />`;
}

function bindPartyField(selectId, inputId, onChange) {
  const select = qs(`#${selectId}`);
  const input = qs(`#${inputId}`);
  select.addEventListener('change', () => {
    const other = select.value === 'other';
    input.hidden = !other;
    if (other) input.focus();
    else input.value = '';
    if (onChange) onChange();
  });
  if (onChange) input.addEventListener('input', onChange);
}

function partyFieldValue(selectId, inputId) {
  const select = qs(`#${selectId}`);
  if (select.value === 'other') return Number(qs(`#${inputId}`).value) || 0;
  return Number(select.value) || 0;
}

// --- Nova reserva manual ---

function openNewReservationModal() {
  const mount = qs('#modal-mount');
  // Select nativo em vez de input numerico: no iPhone o teclado numerico costuma
  // nao abrir dentro do modal, deixando o campo aparentemente travado.
  mount.innerHTML = `
    <div class="modal-backdrop" id="new-res-backdrop">
      <div class="modal">
        <div class="modal__header">
          <h2 style="margin:0;">Nova reserva manual</h2>
          <button class="modal__close" id="new-res-close" type="button">&times;</button>
        </div>
        <div id="new-res-alert"></div>
        <form id="new-res-form">
          <div class="form-grid mb-16">
            <div class="form-field">
              <label for="nr-name">Nome</label>
              <input type="text" id="nr-name" required maxlength="120" />
            </div>
            <div class="form-field">
              <label for="nr-phone">Telefone/WhatsApp</label>
              <input type="tel" id="nr-phone" required maxlength="20" />
            </div>
            <div class="form-field">
              <label for="nr-email">E-mail</label>
              <input type="email" id="nr-email" required maxlength="160" />
            </div>
            <div class="form-field">
              <label for="nr-party">Quantidade de pessoas</label>
              ${partyFieldMarkup('nr-party', 'nr-party-other')}
            </div>
            ${reservationDateField('nr-date', { min: todayISO() })}
            <div class="form-field">
              <label for="nr-time">Horário</label>
              <select id="nr-time" required><option value="">Selecione a data primeiro</option></select>
              <input type="time" id="nr-time-other" style="margin-top:8px;" hidden />
            </div>
          </div>
          <div class="form-field">
            <label for="nr-customer-notes">Observação do cliente (opcional)</label>
            <textarea id="nr-customer-notes" rows="2" maxlength="500"></textarea>
          </div>
          <div class="form-field">
            <label for="nr-internal-notes">Observação interna (opcional, não visível ao cliente)</label>
            <textarea id="nr-internal-notes" rows="2" maxlength="500"></textarea>
          </div>
          <div class="form-field checkbox-field" style="display:flex; align-items:center; gap:8px;">
            <input type="checkbox" id="nr-marketing" style="width:auto;" />
            <label for="nr-marketing" style="margin:0; font-weight:400;">Cliente aceitou receber novidades/promoções</label>
          </div>
          <button type="submit" class="btn btn--primary btn--block mt-16" id="nr-submit-btn">Criar reserva</button>
        </form>
      </div>
    </div>
  `;

  qs('#new-res-close').addEventListener('click', closeModal);
  qs('#new-res-backdrop').addEventListener('click', (evt) => {
    if (evt.target.id === 'new-res-backdrop') closeModal();
  });
  qs('#nr-phone').addEventListener('input', () => {
    qs('#nr-phone').value = maskPhoneBR(qs('#nr-phone').value);
  });
  bindReservationDate('nr-date');
  qs('#nr-date').addEventListener('change', loadTimeOptionsForNewReservation);
  qs('#nr-time').addEventListener('change', () => {
    const custom = qs('#nr-time').value === CUSTOM_TIME;
    qs('#nr-time-other').hidden = !custom;
    qs('#nr-time-other').required = custom;
  });
  bindPartyField('nr-party', 'nr-party-other', () => {
    clearTimeout(nrDebounceTimer);
    nrDebounceTimer = setTimeout(loadTimeOptionsForNewReservation, 250);
  });
  qs('#new-res-form').addEventListener('submit', submitNewReservation);
}

// Admin ve toda a grade, inclusive horarios lotados (marcados), e pode
// digitar um horario fora dela. O banco aceita; a confirmacao fica no submit.
async function loadTimeOptionsForNewReservation() {
  clearTimeout(nrDebounceTimer);
  const dateInput = qs('#nr-date');
  if (!dateInput) return;
  const date = updateReservationDate(dateInput);
  const party = partyFieldValue('nr-party', 'nr-party-other');
  const select = qs('#nr-time');
  qs('#nr-time-other').hidden = true;
  qs('#nr-time-other').required = false;
  if (!date || !party) {
    select.innerHTML = '<option value="">Selecione data e pessoas</option>';
    return;
  }
  select.innerHTML = '<option value="">Carregando…</option>';
  const { slots, error } = await fetchAvailableSlots(date, party);
  if (!select.isConnected || dateInput.value !== date || partyFieldValue('nr-party', 'nr-party-other') !== party) return;
  if (error) {
    select.innerHTML = '<option value="">Erro ao carregar horários</option>';
    return;
  }
  const options = slots.map((s) => {
    const label = s.is_available
      ? formatTimeBR(s.time_slot)
      : `${formatTimeBR(s.time_slot)} — lotado (${Math.max(s.spots_remaining, 0)} vagas)`;
    return `<option value="${s.time_slot}" data-full="${s.is_available ? '' : '1'}">${label}</option>`;
  });
  select.innerHTML = `<option value="">${slots.length ? 'Selecione…' : 'Sem horários na grade'}</option>` +
    options.join('') +
    `<option value="${CUSTOM_TIME}">Outro horário (digitar)</option>`;
}

async function submitNewReservation(evt) {
  evt.preventDefault();
  const dateInput = qs('#nr-date');
  const date = updateReservationDate(dateInput);
  if (!dateInput.reportValidity()) return;
  const btn = qs('#nr-submit-btn');
  const alertEl = qs('#new-res-alert');
  alertEl.innerHTML = '';

  const party = partyFieldValue('nr-party', 'nr-party-other');
  if (!party) {
    alertEl.innerHTML = '<div class="alert alert--danger">Informe a quantidade de pessoas.</div>';
    return;
  }

  const select = qs('#nr-time');
  const custom = select.value === CUSTOM_TIME;
  const time = custom ? qs('#nr-time-other').value : select.value;
  if (!time) {
    alertEl.innerHTML = '<div class="alert alert--danger">Selecione ou digite um horário.</div>';
    return;
  }
  if (custom && !confirm(`${formatTimeBR(time)} está fora da grade de horários. Criar a reserva mesmo assim?`)) return;
  if (select.selectedOptions[0]?.dataset.full && !confirm('Este horário já está lotado para essa quantidade de pessoas. Criar a reserva mesmo assim?')) return;

  setLoading(btn, true, 'Criando...');

  const { error } = await supabase.rpc('fn_create_reservation', {
    p_name: qs('#nr-name').value.trim(),
    p_email: qs('#nr-email').value.trim(),
    p_phone: qs('#nr-phone').value.trim(),
    p_date: date,
    p_time: time,
    p_party_size: party,
    p_notes: qs('#nr-customer-notes').value.trim() || null,
    p_marketing_opt_in: qs('#nr-marketing').checked,
    p_accepted_policy: true,
    p_honeypot: null,
    p_internal_notes: qs('#nr-internal-notes').value.trim() || null,
    p_attribution: {},
  });

  setLoading(btn, false);

  if (error) {
    alertEl.innerHTML = `<div class="alert alert--danger">${error.message}</div>`;
    return;
  }

  showToast('Reserva criada com sucesso.');
  void refreshPendingAttendance();
  closeModal();
  await loadReservations();
}

// --- CSV ---

function exportCSV() {
  if (!pageRows.length) {
    showToast('Nada para exportar.', 'danger');
    return;
  }
  const columns = [
    { key: 'public_code', label: 'Código' },
    { key: 'reservation_date', label: 'Data' },
    { key: 'reservation_time', label: 'Horário' },
    { key: 'customer_name_snapshot', label: 'Cliente' },
    { key: 'customer_phone_snapshot', label: 'Telefone' },
    { key: 'customer_notes', label: 'Observação' },
    { key: 'party_size', label: 'Pessoas' },
    { key: 'status', label: 'Status' },
    { key: 'source', label: 'Origem' },
    { key: 'openai_oppref', label: 'OpenAI oppref' },
    { key: 'utm_source', label: 'UTM source' },
    { key: 'utm_campaign', label: 'UTM campanha' },
    { key: 'chatgpt_campaign_id', label: 'ChatGPT campaign ID' },
    { key: 'created_at', label: 'Cadastrada em' },
  ];
  const csv = toCSV(pageRows, columns);
  downloadTextFile(`reservas_${todayISO()}.csv`, csv);
}

init();
