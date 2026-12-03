import { words } from './i18n.js';

const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));
const stored = key => { try { return localStorage.getItem(`parcours-${key}`); } catch { return null; } };
const remember = (key, value) => { try { localStorage.setItem(`parcours-${key}`, value); } catch { /* Preferences remain usable in memory. */ } };
let language = stored('language') === 'en' ? 'en' : 'fr';
let token = null, actor = null, expiresAt = null, users = [], notifications = [], detail = null, view = 'login';
let demoControllerToken = null;
const issuedTokens = new Set();
let dialogReturn = null, reauthReturn = null, working = false, liveRefreshFailed = false;
const demoMode = document.body.dataset.demo === 'true';
const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const t = key => words[key]?.[language === 'fr' ? 0 : 1] ?? key;
const statusText = status => t({
  PENDING_IT_CHECK:'statusPendingIt',
  ACCOUNT_PROVISIONED:'statusAccountProvisioned',
  OFFBOARDING_INITIATED:'statusOffboardingScheduled',
}[status] || status);
const states = ['PENDING_IT_CHECK','ON_HOLD_HARDWARE','ACCOUNT_PROVISIONED','ACTIVE','REJECTED','OFFBOARDING_INITIATED','MAILBOX_MONITORING','REMINDER_SENT','CLOSED'];
const announce = message => { $('#live-status').textContent = ''; setTimeout(() => { $('#live-status').textContent = message; }, 40); };
const focusHeading = () => requestAnimationFrame(() => $(`#${view}-view h1`)?.focus());

function translate() {
  document.documentElement.lang = language;
  $$('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  $$('[data-i18n-aria]').forEach(el => el.setAttribute('aria-label', t(el.dataset.i18nAria)));
  $('#language').textContent = language === 'fr' ? 'EN' : 'FR';
  $('#language').lang = language === 'fr' ? 'en' : 'fr';
  $('#language').setAttribute('aria-label', language === 'fr' ? 'Switch to English' : 'Passer en français');
  $('.brand').setAttribute('aria-label', language === 'fr' ? 'Parcours — Accueil' : 'Parcours — Home');
  if ($('#actor-switch')) {
    const zoneName = (zone, locale) => new Intl.DateTimeFormat(locale,{timeZone:zone,timeZoneName:'short'}).formatToParts(new Date()).find(part => part.type === 'timeZoneName').value;
    const labels = [language === 'fr' ? 'RH · France':'HR · France', 'IT · France',
      `Manager · ${language === 'fr' ? 'Allemagne':'Germany'} [EN/${zoneName('Europe/Berlin','en-GB')}]`,
      `Manager · USA [EN/${zoneName('America/New_York','en-US')}]`,
      language === 'fr' ? 'Collaborateur · France':'Employee · France'];
    [...$('#actor-switch').options].forEach((option,index) => { option.textContent = labels[index]; });
  }
  const selected = $('#status-filter').value;
  $('#status-filter').innerHTML = `<option value="">${t('all')}</option>${states.map(s => `<option value="${s}">${statusText(s)}</option>`).join('')}`;
  $('#status-filter').value = selected;
  if (actor) {
    identity();
    renderDashboard();
    if (detail) renderDetail();
    renderNotifications();
  }
  setTitle();
}

function setTitle() {
  const title = view === 'detail' && detail ? detail.user.full_name : t({ login:'signin', dashboard:'cases', notifications:'notifications' }[view]);
  document.title = `${title} · Parcours — FläktGroup`;
}

function showView(name, focus = true) {
  view = name;
  ['login','dashboard','detail','notifications'].forEach(id => { $(`#${id}-view`).hidden = id !== name; });
  $$('nav [data-action]').forEach(button => {
    const current = button.dataset.action === (name === 'detail' ? 'dashboard' : name);
    if (current) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
  });
  setTitle();
  if (focus) focusHeading();
}

function identity() {
  $('#identity').innerHTML = `<strong>${escape(actor.full_name)}</strong><small>${t(actor.role)}</small>`;
  $('#sidebar').hidden = false;
  $('#logout').hidden = false;
  $('#new-button').hidden = actor.role !== 'HR';
  $('#notification-bell').hidden = false;
  if ($('#actor-control')) { $('#actor-control').hidden = false; $('#actor-switch').value = actor.email; }
}

class ApiError extends Error {
  constructor(status, payload) { super(payload?.error?.code || 'internal_error'); this.status = status; this.details = payload?.error?.details || []; }
}

async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, { ...options, headers: { ...(token ? { Authorization:`Bearer ${token}` } : {}), ...(options.body ? { 'Content-Type':'application/json' } : {}), ...options.headers }, cache:'no-store' });
  } catch { throw new Error('networkError'); }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && token && !options.background && !path.startsWith('/auth/login')) requestReauth();
    throw new ApiError(response.status, payload);
  }
  return payload;
}

async function allPages(path) {
  const list = [];
  for (let offset = 0;; offset += 200) {
    const page = await api(`${path}${path.includes('?') ? '&' : '?'}limit=200&offset=${offset}`);
    list.push(...page);
    if (page.length < 200) return list;
  }
}

function showError(error, form = null) {
  const key = error.message in words ? error.message : 'internal_error';
  if (form) {
    const errors = error.details.map(item => ({ field:item.field, message:t('validation_error') }));
    if (key === 'duplicate_email') errors.push({ field:'email', message:t(key) });
    if (errors.length) formErrors(form, errors); else {
      const summary = $('.form-errors', form);
      summary.textContent = t(key); summary.hidden = false; summary.focus();
    }
  } else {
    $('#global-error').textContent = t(key); $('#global-error').hidden = false;
  }
}

function clearErrors(form) {
  $$('.field-error', form).forEach(el => el.remove());
  $$('[aria-invalid]', form).forEach(el => {
    el.removeAttribute('aria-invalid');
    const help = (el.getAttribute('aria-describedby') || '').split(' ').filter(id => !id.endsWith('-error')).join(' ');
    if (help) el.setAttribute('aria-describedby', help); else el.removeAttribute('aria-describedby');
  });
  const summary = $('.form-errors', form); summary.hidden = true; summary.innerHTML = '';
}

function formErrors(form, errors) {
  const summary = $('.form-errors', form);
  summary.innerHTML = `<strong>${t('errorsHeading')}</strong><ul>${errors.map(error => {
    const input = form.elements.namedItem(error.field);
    if (!(input instanceof HTMLElement)) return `<li>${escape(error.message)}</li>`;
    const errorId = `${input.id}-error`;
    input.setAttribute('aria-invalid','true');
    input.setAttribute('aria-describedby', [input.getAttribute('aria-describedby'), errorId].filter(Boolean).join(' '));
    const paragraph = document.createElement('p'); paragraph.id = errorId; paragraph.className = 'field-error'; paragraph.setAttribute('role','alert'); paragraph.textContent = error.message;
    input.closest('.field, .check-label')?.append(paragraph);
    const label = input.labels?.[0]?.textContent || t(error.field);
    return `<li><a href="#${escape(input.id)}">${escape(label)} : ${escape(error.message)}</a></li>`;
  }).join('')}</ul>`;
  summary.hidden = false; summary.focus();
}

function validate(form) {
  clearErrors(form);
  const errors = [];
  $$('input, select, textarea', form).forEach(input => {
    if (input.disabled || input.readOnly) return;
    let message;
    if (input.required && (input.type === 'checkbox' ? !input.checked : !input.value.trim())) message = t('requiredError');
    else if (input.type === 'email' && !input.validity.valid) message = t('emailError');
    else if (input.type === 'number' && !input.validity.valid) message = t('numberError');
    else if (input.type === 'datetime-local' && input.value && Number.isNaN(new Date(input.value).getTime())) message = t('dateError');
    else if (!input.validity.valid) message = t('validation_error');
    if (message) errors.push({ field:input.name, message });
  });
  if (errors.length) { formErrors(form, errors); return false; }
  return true;
}

async function loadData() {
  const [newUsers, newNotifications] = await Promise.all([allPages('/users'), allPages(`/notifications/${actor.id}`)]);
  users = newUsers; notifications = newNotifications;
  renderDashboard(); renderNotifications();
  $('#global-error').hidden = true;
}

function canAct(user) {
  if (user.role !== 'EMPLOYEE') return false;
  if (actor.role === 'HR') return user.status === 'ACTIVE';
  if (actor.role === 'IT') return ['PENDING_IT_CHECK','ON_HOLD_HARDWARE','ACCOUNT_PROVISIONED'].includes(user.status) || (user.status === 'REMINDER_SENT' && !user.it_closure_confirmed);
  return actor.role === 'MANAGER' && user.manager_id === actor.id && user.status === 'REMINDER_SENT' && !user.manager_closure_confirmed;
}

function badge(status) {
  const icon = status === 'ACTIVE' || status === 'CLOSED' ? '✓' : status === 'ON_HOLD_HARDWARE' ? 'Ⅱ' : status === 'REMINDER_SENT' || status === 'REJECTED' ? '!' : '◷';
  return `<span class="badge ${status === 'ACTIVE' || status === 'CLOSED' ? 'active' : status === 'ON_HOLD_HARDWARE' ? 'hold' : ['REMINDER_SENT','REJECTED'].includes(status) ? 'alert' : ''}"><span aria-hidden="true">${icon}</span> ${statusText(status)}</span>`;
}
function nextLabel(user) {
  if (['PENDING_IT_CHECK','ON_HOLD_HARDWARE','ACCOUNT_PROVISIONED'].includes(user.status)) return t(user.status === 'PENDING_IT_CHECK' ? 'awaitDecision' : 'awaitIT');
  if (user.status === 'OFFBOARDING_INITIATED') return `${t('offboardingScheduled')} · ${date(user.departure_date)}`;
  if (user.status === 'MAILBOX_MONITORING') return t('awaitingPreclosureReminder');
  if (user.status === 'REMINDER_SENT') return `${t('itApproval')} : ${t(user.it_closure_confirmed ? 'confirmed':'pending')} · ${t('managerApproval')} : ${t(user.manager_closure_confirmed ? 'confirmed':'pending')}`;
  return t(user.status === 'ACTIVE' ? 'activeNext' : 'noAction');
}

function date(value) {
  if (!value) return t('notProvided');
  return new Intl.DateTimeFormat(language === 'fr' ? 'fr-FR':'en-GB', { dateStyle:'medium', timeStyle:'short', timeZone:actor?.timezone || browserZone }).format(new Date(value)) + ` (${actor?.timezone || browserZone})`;
}

function renderDashboard() {
  const employees = users.filter(u => u.role === 'EMPLOYEE');
  const metrics = [[employees.filter(u => u.status === 'PENDING_IT_CHECK').length,'PENDING_IT_CHECK'],[employees.filter(u => u.status === 'ON_HOLD_HARDWARE').length,'blocked'],[employees.filter(u => u.status === 'ACTIVE').length,'activeEmployees'],[employees.filter(u => ['MAILBOX_MONITORING','REMINDER_SENT'].includes(u.status)).length,'departures']];
  $('#metrics').innerHTML = metrics.map(([count,label], i) => `<div class="metric ${i === 1 ? 'emphasis':''}"><strong>${count}</strong><span>${t(label)}</span></div>`).join('');
  renderCases();
}

function renderCases() {
  const query = $('#search').value.toLocaleLowerCase().trim();
  const status = $('#status-filter').value;
  const list = users.filter(u => u.role === 'EMPLOYEE' && (!query || `${u.full_name} ${u.email}`.toLocaleLowerCase().includes(query)) && (!status || u.status === status) && (!$('#mine-filter').checked || canAct(u)));
  list.sort((a,b) => Number(canAct(b)) - Number(canAct(a)) || a.full_name.localeCompare(b.full_name, language));
  $('#result-count').textContent = `${list.length} ${t('results')}`;
  $('#empty-cases').hidden = list.length !== 0;
  $('#case-list').innerHTML = list.map(user => `<li class="case-row"><div class="person"><span class="avatar" aria-hidden="true">${escape(user.full_name.split(/\s+/).map(part => part[0]).slice(0,2).join(''))}</span><div><span class="person-name">${escape(user.full_name)}</span><small>${escape(user.department || user.email)}</small></div></div>${badge(user.status)}<div class="next-step">${nextLabel(user)}${canAct(user) ? `<small>${t('toDo')}</small>` : ''}</div><button type="button" data-action="open-case" data-id="${user.id}" aria-label="${t('open')} : ${escape(user.full_name)}">${t('open')}</button></li>`).join('');
}

async function openCase(id) {
  detail = await api(`/users/${id}/timeline`);
  renderDetail(); showView('detail');
}

function renderDetail() {
  const u = detail.user;
  const manager = users.find(person => person.id === u.manager_id);
  const actions = detail.pending_actions.filter(action => action.can_execute);
  const labels = { 'hardware-check':'checkHardware', 'resolve-hardware':'resolveHardware', activate:'activate', offboard:'offboard', reject:'rejectRequest', 'confirm-closure':'confirmClosure' };
  const facts = [['email',u.email],['department',u.department || t('notProvided')],['country',u.country || t('notProvided')],['manager_id',manager?.full_name || (u.manager_id ? `#${u.manager_id}` : t('notProvided'))],['start_date',date(u.start_date)],['hardware',t(u.hardware_available === null ? 'notChecked' : u.hardware_available ? 'available':'unavailable')]];
  if (u.investment_ticket_ref) facts.push(['ticket',u.investment_ticket_ref]);
  if (u.departure_date) facts.push(['departure_date',date(u.departure_date)],['mailboxEnd',date(u.mailbox_end_date)]);
  const hint = u.status === 'CLOSED' ? 'closedLocal' : u.status === 'REJECTED' ? 'rejectedHint' : u.status === 'OFFBOARDING_INITIATED' ? 'scheduledHint' : ['MAILBOX_MONITORING','REMINDER_SENT'].includes(u.status) ? 'monitorHint' : u.status === 'ON_HOLD_HARDWARE' ? 'holdHint' : u.status === 'ACTIVE' ? 'activeHint' : 'waitHint';
  const employeeChecklist = actor.id === u.id && u.status === 'ACTIVE' ? `<section class="panel" aria-labelledby="first-steps-heading"><h2 id="first-steps-heading">${t('firstStepsTitle')}</h2><p>${t('firstStepsIntro')}</p><ol><li>${t('firstStepIdentity')}</li><li>${t('firstStepCredentials')}</li><li>${t('firstStepAccess')}</li><li>${t('firstStepHelp')}</li></ol></section>` : '';
  const simulateDeparture = demoMode && ['IT','HR'].includes(actor.role) && u.status === 'OFFBOARDING_INITIATED' ? `<button type="button" data-action="workflow" data-kind="simulate-departure">${t('simulateDeparture')}</button>` : '';
  $('#detail-view').innerHTML = `<button type="button" class="text-button back-button" data-action="dashboard">${t('back')}</button><div class="page-heading"><div><p class="eyebrow">${t('lifecycle')}</p><h1 id="detail-title" tabindex="-1">${escape(u.full_name)}</h1>${badge(u.status)}</div><button type="button" data-action="refresh-detail">${t('refresh')}</button></div>${mailboxCountdown(u)}<ol class="progress" aria-label="${t('lifecycle')}">${progressSteps(u)}</ol><div class="detail-layout"><div><section class="panel" aria-labelledby="next-heading"><h2 id="next-heading">${t('next')}</h2><p>${t(hint)}</p>${u.departure_date && ['MAILBOX_MONITORING','REMINDER_SENT','CLOSED'].includes(u.status) ? `<p>${t('itApproval')} : <strong>${t(u.it_closure_confirmed ? 'confirmed':'pending')}</strong><br>${t('managerApproval')} : <strong>${t(u.manager_closure_confirmed ? 'confirmed':'pending')}</strong></p>`:''}<div class="action-buttons">${actions.map(action => `<button type="button" class="primary" data-action="workflow" data-kind="${action.action}">${t(labels[action.action])}</button>`).join('')}${simulateDeparture}${demoMode && ['IT','HR'].includes(actor.role) && u.status === 'MAILBOX_MONITORING' ? `<button type="button" data-action="workflow" data-kind="simulate-reminder">${t('simulateJ3')}</button>`:''}</div></section>${employeeChecklist}<section class="panel" aria-labelledby="profile-heading"><h2 id="profile-heading">${t('profile')}</h2><dl class="facts">${facts.map(([key,value]) => `<div><dt>${t(key)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl></section></div><section class="panel" aria-labelledby="history-heading"><h2 id="history-heading">${t('history')}</h2><ol class="timeline">${detail.audit_logs.length ? detail.audit_logs.map(log => `<li><strong>${t(log.action)}</strong><time datetime="${escape(log.timestamp)}">${escape(date(log.timestamp))}</time><small>${t(log.actor_role === 'SYSTEM' ? 'system' : log.actor_role)}</small><small>${log.previous_status ? t(log.previous_status) : '?'} &rarr; ${t(log.new_status)}</small>${log.comment ? `<p>${escape(log.comment)}</p>`:''}</li>`).join('') : `<li>${t('timelineEmpty')}</li>`}</ol></section></div>`;
  if (view === 'detail') setTitle();
}

function renderNotifications() {
  const unread = notifications.filter(n => !n.is_read).length;
  $('#unread-count').textContent = unread;
  $('#unread-count').setAttribute('aria-label',`${unread} ${t('unread')}`);
  $('#bell-count').textContent = unread;
  $('#notification-bell').setAttribute('aria-label',`${t('notifications')} · ${unread} ${t('unread')}`);
  for (const container of [$('#notification-list'), $('#drawer-list')].filter(Boolean)) {
    const heading = container.id === 'drawer-list' ? 'h3':'h2';
    container.innerHTML = notifications.length ? notifications.map(n => `<li class="notification ${n.is_read ? '' : 'unread'}"><span class="badge">${t(n.is_read ? 'read':'unread')}</span> <span class="badge ${n.type === 'WARNING_CLOSURE' ? 'alert':''}">${t(n.type)}</span><${heading} lang="${actor.preferred_language.toLowerCase()}">${escape(n.title)}</${heading}><p lang="${actor.preferred_language.toLowerCase()}">${escape(n.message)}</p><time datetime="${escape(n.created_at)}">${escape(date(n.created_at))}</time><div class="action-buttons"><button type="button" data-action="open-case" data-id="${n.target_user_id}">${t('viewCase')} #${n.target_user_id}</button>${n.is_read ? '' : `<button type="button" data-action="mark-read" data-id="${n.id}">${t('markRead')}</button>`}</div></li>`).join('') : `<li class="empty"><${heading}>${t('noNotifications')}</${heading}></li>`;
  }
}

function progressSteps(user) {
  const onboarding = ['REQUESTED','PENDING_IT_CHECK','ON_HOLD_HARDWARE','ACCOUNT_PROVISIONED','ACTIVE'];
  const offboarding = ['OFFBOARDING_INITIATED','MAILBOX_MONITORING','REMINDER_SENT','CLOSED'];
  const stages = user.status === 'REJECTED' ? [...onboarding,'REJECTED'] : [...onboarding,...offboarding];
  const reached = new Set(detail.audit_logs.flatMap(log => [log.previous_status,log.new_status]));
  return stages.map((state,index) => {
    const current = state === user.status;
    const passed = reached.has(state) && !current;
    const skipped = !reached.has(state) && index < stages.indexOf(user.status);
    const note = current ? (state === 'ON_HOLD_HARDWARE' ? 'blockedStep':'currentStep') : passed ? 'completedStep' : skipped ? 'skippedStep':'upcomingStep';
    return `<li class="${passed ? 'done':''}" ${current ? 'aria-current="step"':''}><span aria-hidden="true">${passed ? '✓' : current ? '◉' : skipped ? '—' : '○'}</span> ${statusText(state)}<span class="step-note">${t(note)}</span></li>`;
  }).join('');
}

function mailboxCountdown(user) {
  if (!user.mailbox_end_date || user.status === 'CLOSED') return '';
  const days = Math.ceil((new Date(user.mailbox_end_date) - new Date()) / 86400000);
  const target = user.status === 'OFFBOARDING_INITIATED' ? `${t('departure_date')} : <strong>${escape(date(user.departure_date))}</strong><br>` : '';
  return `<p class="notice ${days <= 3 ? 'warning':'info'}">${target}${t('mailboxEnd')} : <strong>${escape(date(user.mailbox_end_date))}</strong><br>${days < 0 ? `${Math.abs(days)} ${t('daysOverdue')}` : `${days} ${t('daysRemaining')}`}</p>`;
}

$('#actor-switch')?.addEventListener('change', async event => {
  const control = event.target, previous = actor.email, previousId = view === 'detail' ? detail?.user.id : null;
  control.disabled = true;
  try {
    const result = await api('/demo/switch-actor',{method:'POST',body:JSON.stringify({email:control.value}),headers:{Authorization:`Bearer ${demoControllerToken}`}});
    token = result.access_token; issuedTokens.add(token); actor = result.user; expiresAt = new Date(result.expires_at);
    language = actor.preferred_language === 'EN' ? 'en':'fr'; remember('language',language);
    detail = null; users = []; notifications = []; translate(); identity();
    await loadData();
    if (previousId && users.some(user => user.id === previousId)) await openCase(previousId);
    else showView('dashboard');
    announce(`${t('roleSwitched')} : ${actor.full_name}, ${t(actor.role)}. ${actor.timezone}.`);
  } catch (error) { control.value = previous; showError(error); }
  finally { control.disabled = false; }
});

setInterval(async () => {
  if (!actor || working || document.hidden || $('#dialog').open || $('#reauth-dialog').open) return;
  try {
    const fresh = await api(`/notifications/${actor.id}?unread=true&limit=200`,{background:true});
    const known = new Set(notifications.map(n => n.id));
    const incoming = fresh.filter(n => !known.has(n.id));
    if (!incoming.length) return;
    notifications = [...incoming, ...notifications];
    // Keep the focused list intact until the user asks to refresh it.
    const count = notifications.filter(n => !n.is_read).length;
    $('#bell-count').textContent = count; $('#unread-count').textContent = count;
    $('#notification-bell').setAttribute('aria-label',`${t('notifications')} · ${count} ${t('unread')}`);
    announce(`${incoming.length} ${t('newNotifications')}`);
  } catch { /* The next user action reports connection errors without interrupting reading. */ }
},30000);

setInterval(async () => {
  if (!actor || working || document.hidden || $('#dialog').open || $('#reauth-dialog').open) return;
  try {
    const refreshed = await allPages('/users');
    if (liveRefreshFailed) $('#global-error').hidden = true;
    liveRefreshFailed = false;
    const previous = new Map(users.map(user => [user.id, user]));
    const changed = refreshed.filter(user => previous.get(user.id)?.updated_at !== user.updated_at);
    users = refreshed;
    if (!changed.length) return;
    renderDashboard();
    if (detail && changed.some(user => user.id === detail.user.id)) {
      const focused = document.activeElement;
      const focusAction = focused?.dataset?.action;
      const focusKind = focused?.dataset?.kind;
      const wasInDetail = $('#detail-view').contains(focused);
      detail = await api(`/users/${detail.user.id}/timeline`);
      renderDetail();
      if (focusAction) {
        const selector = `[data-action="${CSS.escape(focusAction)}"]${focusKind ? `[data-kind="${CSS.escape(focusKind)}"]` : ''}`;
        $(selector, $('#detail-view'))?.focus();
      } else if (wasInDetail) $('#detail-title').focus();
      const updated = detail.user;
      announce(`${t('statusUpdated')} : ${updated.full_name}, ${statusText(updated.status)}.`);
    } else {
      announce(t('casesUpdated'));
    }
  } catch (error) {
    if (!liveRefreshFailed) showError(error);
    liveRefreshFailed = true;
  }
},30000);

function openDialog(title, html, trigger = document.activeElement) {
  dialogReturn = trigger;
  $('#dialog-title').textContent = title;
  $('#dialog-content').innerHTML = html;
  $('#dialog').classList.remove('drawer');
  $('#dialog').showModal();
  $('#dialog-title').focus();
}

function closeDialog() { $('#dialog').close(); }
$('#dialog').addEventListener('close', () => {
  if (dialogReturn?.isConnected && !dialogReturn.hidden) dialogReturn.focus(); else focusHeading();
});

function field(name, type = 'text', options = {}) {
  const id = `f-${name}`;
  const label = t(name) + (options.optional ? ` (${t('optional')})` : '');
  const attrs = `id="${id}" name="${name}" ${options.optional ? '' : 'required'} ${options.help ? `aria-describedby="${id}-help"` : ''} ${options.attrs || ''}`;
  const control = type === 'select' ? `<select ${attrs}>${options.options}</select>` : type === 'textarea' ? `<textarea ${attrs} maxlength="2000"></textarea>` : `<input type="${type}" ${attrs} value="${escape(options.value || '')}">`;
  return `<div class="field"><label for="${id}">${label}</label>${control}${options.help ? `<p class="field-help" id="${id}-help">${escape(options.help)}</p>`:''}</div>`;
}

function actionForm(content, kind, submitLabel = 'save', danger = false) {
  return `<form id="action-form" data-kind="${kind}" novalidate><div class="form-errors notice error" role="alert" tabindex="-1" hidden></div>${content}<div class="form-actions"><button type="button" data-action="close-dialog">${t('cancel')}</button><button type="submit" class="${danger ? 'danger':'primary'}">${t(submitLabel)}</button></div></form>`;
}

function newCase() {
  const managers = users.filter(u => u.role === 'MANAGER' && u.status === 'ACTIVE');
  const options = `<option value="">${t('select')}</option>${managers.map(u => `<option value="${u.id}">${escape(u.full_name)} · ${escape(u.country || u.timezone)}</option>`).join('')}`;
  openDialog(t('newCase'), actionForm(`<p class="required-note">${t('required')}</p>${field('full_name','text',{attrs:'maxlength="200" autocomplete="name"'})}${field('email','email',{attrs:'maxlength="254" autocomplete="email"'})}<div class="form-grid">${field('department','text',{optional:true,attrs:'maxlength="120"'})}${field('country','text',{optional:true,attrs:'maxlength="100"'})}</div>${field('manager_id','select',{options})}${field('start_date','datetime-local',{help:`${t('localTime')} ${browserZone}.`})}${field('timezone','text',{value:browserZone,help:t('timezoneHelp'),attrs:'maxlength="100"'})}${field('preferred_language','select',{options:'<option value="FR" lang="fr">Français</option><option value="EN" lang="en">English</option>'})}`, 'onboard','create'));
}

function workflowDialog(kind) {
  const u = detail.user;
  let content = `<p><strong>${escape(u.full_name)}</strong> · ${escape(u.email)}</p>`, title, button = 'save', danger = false;
  const hints = { 'resolve-hardware':'resolveHint', activate:'activateHint', offboard:'scheduledOffboardHint', reject:'rejectHint', 'confirm-closure':'closureHint', 'simulate-reminder':'simulateHint', 'simulate-departure':'simulateDepartureHint' };
  const titles = { 'hardware-check':'checkHardware', 'resolve-hardware':'resolveHardware', activate:'activate', offboard:'offboard', reject:'rejectRequest', 'confirm-closure':'confirmClosure', 'simulate-reminder':'simulateJ3', 'simulate-departure':'simulateDeparture' };
  title = t(titles[kind]);
  if (hints[kind]) content += `<div class="notice ${['offboard','confirm-closure'].includes(kind) ? 'warning':'info'}">${t(hints[kind])}</div>`;
  if (kind === 'hardware-check') content += field('is_available','select',{help:t('hardwareHelp'),options:`<option value="">${t('select')}</option><option value="true">${t('yes')}</option><option value="false">${t('no')}</option>`});
  if (['hardware-check','resolve-hardware'].includes(kind)) content += field('comment','textarea',{optional:true});
  if (kind === 'reject') content += field('reason','textarea',{help:t('rejectionReasonHelp')});
  if (kind === 'offboard') {
    const bases = ['6(1)(a)','6(1)(b)','6(1)(c)','6(1)(d)','6(1)(e)','6(1)(f)'];
    const basisOptions = `<option value="">${t('select')}</option>${bases.map(basis => `<option value="${basis}">${t(`basis6${basis.slice(-2, -1)}`)}</option>`).join('')}`;
    content += field('departure_date','datetime-local',{help:`${t('localTime')} ${browserZone}.`})
      + field('retention_plan','select',{options:`<option value="STANDARD">${t('standardRetention')}</option><option value="LONG">${t('longRetention')}</option>`})
      + field('retention_days','select',{options:`<option value="30">30 ${t('days')}</option><option value="90">90 ${t('days')}</option><option value="180">180 ${t('days')}</option><option value="365">365 ${t('days')}</option>`})
      + field('retention_legal_basis','select',{help:t('retentionBasisHelp'),options:basisOptions})
      + field('retention_purpose','textarea',{help:t('retentionPurposeHelp'),attrs:'minlength="10" maxlength="1000"'});
  }
  if (['offboard','confirm-closure','reject'].includes(kind)) {
    content += `<label class="check-label" for="f-acknowledge"><input id="f-acknowledge" name="acknowledge" type="checkbox" required><span>${t('acknowledge')}</span></label>`;
    button = 'confirmAction'; danger = true;
  }
  openDialog(title, actionForm(content,kind,button,danger));
  if (kind === 'hardware-check') syncHardwareReason();
  if (kind === 'offboard') syncRetentionPlan();
}

function syncHardwareReason() {
  const choice = $('#f-is_available'), reason = $('#f-comment');
  if (!choice || !reason) return;
  const required = choice.value === 'false';
  reason.required = required;
  const label = reason.labels?.[0];
  if (label) label.textContent = `${t('comment')}${required ? '' : ` (${t('optional')})`}`;
}

function syncRetentionPlan() {
  const plan = $('#f-retention_plan'), durations = $('#f-retention_days');
  if (!plan || !durations) return;
  const long = plan.value === 'LONG';
  [...durations.options].forEach(option => {
    option.disabled = long ? option.value === '30' : option.value !== '30';
    option.hidden = option.disabled;
  });
  if (long && durations.value === '30') durations.value = '90';
  if (!long) durations.value = '30';
}

async function submitAction(form) {
  if (working || !validate(form)) return;
  const kind = form.dataset.kind;
  const data = Object.fromEntries(new FormData(form));
  delete data.acknowledge;
  if (kind === 'onboard') { data.manager_id = Number(data.manager_id); data.start_date = new Date(data.start_date).toISOString(); }
  if (kind === 'hardware-check') data.is_available = data.is_available === 'true';
  if (kind === 'offboard') {
    if (new Date(data.departure_date) < new Date(detail.user.start_date)) { formErrors(form,[{field:'departure_date',message:language === 'fr' ? 'Le départ ne peut pas précéder l’arrivée.' : 'Departure cannot precede arrival.'}]); return; }
    data.departure_date = new Date(data.departure_date).toISOString(); data.retention_days = Number(data.retention_days);
  }
  if (kind === 'simulate-reminder' || kind === 'simulate-departure') Object.keys(data).forEach(key => delete data[key]);
  const submit = $('button[type=submit]',form), label = submit.textContent;
  working = true; submit.disabled = true; submit.textContent = t('saving'); form.setAttribute('aria-busy','true');
  let result;
  try {
    result = await api(`/workflow/${kind === 'onboard' ? 'onboard' : `${detail.user.id}/${kind}`}`, { method:'POST', body:JSON.stringify(data) });
  } catch (error) { showError(error,form); }
  finally { working = false; submit.disabled = false; submit.textContent = label; form.removeAttribute('aria-busy'); }
  if (!result) return;
  closeDialog();
  announce(`${t(kind === 'onboard' ? 'created':'success')} ${t(result.user?.status || result.status)}.`);
  try { await loadData(); await openCase(result.user?.id || result.id); } catch (error) { showError(error); }
}

function requestReauth() {
  if (!actor || $('#reauth-dialog').open) return;
  reauthReturn = document.activeElement;
  $('#reauth-email').value = actor.email; $('#reauth-password').value = '';
  clearErrors($('#reauth-form'));
  $('#reauth-dialog').showModal(); $('#reauth-password').focus();
}

async function submitLogin(form, reauth = false) {
  if (working || !validate(form)) return;
  const submit = $('button[type=submit]',form);
  working = true; submit.disabled = true;
  try {
    const result = await api('/auth/login',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(form)))});
    token = result.access_token; expiresAt = new Date(result.expires_at);
    issuedTokens.add(token);
    demoControllerToken = token;
    actor = await api('/auth/me');
    $('input[type=password]',form).value = '';
    $('#session-warning').hidden = true;
    if (reauth) { $('#reauth-dialog').close(); announce(t('sessionRestored')); }
    else { identity(); await loadData(); showView('dashboard'); }
  } catch (error) { showError(error,form); }
  finally { working = false; submit.disabled = false; }
}

$('#reauth-dialog').addEventListener('close',() => { if (reauthReturn?.isConnected) reauthReturn.focus(); });
for (const dialog of $$('dialog')) {
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const controls = $$('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]', dialog).filter(el => el.getClientRects().length);
    const first = controls[0], last = controls.at(-1);
    if (!first) { event.preventDefault(); dialog.focus(); return; }
    if (event.shiftKey && (document.activeElement === first || !controls.includes(document.activeElement))) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && (document.activeElement === last || !controls.includes(document.activeElement))) { event.preventDefault(); first.focus(); }
  });
}
$('#login-form').addEventListener('submit',event => { event.preventDefault(); submitLogin(event.currentTarget); });
$('#reauth-form').addEventListener('submit',event => { event.preventDefault(); submitLogin(event.currentTarget,true); });
$('#dialog-content').addEventListener('submit',event => { event.preventDefault(); if (event.target.id === 'action-form') submitAction(event.target); });
$('#dialog-content').addEventListener('change',event => {
  if (event.target.id === 'f-is_available') syncHardwareReason();
  if (event.target.id === 'f-retention_plan') syncRetentionPlan();
});
$('#filter-form').addEventListener('submit',event => event.preventDefault());
let filterTimer;
$('#filter-form').addEventListener('input',() => { renderCases(); clearTimeout(filterTimer); filterTimer = setTimeout(() => announce($('#result-count').textContent), 350); });
$('#global-search-form').addEventListener('submit',event => event.preventDefault());
$('#global-search').addEventListener('input',event => {
  $('#search').value = event.target.value;
  if (view !== 'dashboard') showView('dashboard');
  renderCases();
});

function help(accessibility = false) {
  openDialog(t(accessibility ? 'accessibility':'helpTitle'), `${accessibility ? '' : `<ol class="guide-list"><li>${t('helpHR')}</li><li>${t('helpIT')}</li><li>${t('helpManager')}</li></ol><h3>${t('signin')}</h3><p>${t('helpSignin')}</p>`}<h3>${t('keyboardTitle')}</h3><p>${t('keyboardText')}</p><p>${t('accessibilityText')}</p><p class="notice info">${t('auditNote')}</p><p>${t('localMailbox')}</p>`);
}

async function act(button) {
  const action = button.dataset.action;
  if (action === 'close-dialog') return closeDialog();
  if (action === 'cancel-reauth') return $('#reauth-dialog').close();
  if (action === 'home') return showView(actor ? 'dashboard':'login');
  if (action === 'dashboard') return showView('dashboard');
  if (action === 'help' || action === 'accessibility') return help(action === 'accessibility');
  if (action === 'reveal') {
    const input = document.getElementById(button.dataset.target); const visible = input.type === 'password';
    input.type = visible ? 'text':'password'; button.setAttribute('aria-pressed',String(visible)); return;
  }
  if (action === 'preferences') {
    openDialog(t('displayTitle'), `<p>${t('displayHelp')}</p><div class="field"><label for="text-scale">${t('textSize')}</label><select id="text-scale"><option value="100">100 %</option><option value="115">115 %</option><option value="125">125 %</option></select></div><label class="check-label" for="high-contrast"><input type="checkbox" id="high-contrast" ${document.documentElement.classList.contains('high-contrast') ? 'checked':''}><span>${t('highContrast')}</span></label><label class="check-label" for="reading-space"><input type="checkbox" id="reading-space" ${document.documentElement.classList.contains('reading-space') ? 'checked':''}><span>${t('readingSpace')}</span></label>`);
    $('#text-scale').value = stored('text-scale') || (document.documentElement.classList.contains('large-text') ? '125':'100'); return;
  }
  if (action === 'reset-filters') { $('#filter-form').reset(); renderCases(); announce($('#result-count').textContent); $('#search').focus(); return; }
  if (action === 'new') return newCase();
  if (action === 'workflow') return workflowDialog(button.dataset.kind);
  if (action === 'logout') {
    openDialog(t('cancelLogout'), `<p>${t('logoutHint')}</p><div class="form-actions"><button type="button" data-action="close-dialog">${t('cancel')}</button><button type="button" class="primary" data-action="confirm-logout">${t('logout')}</button></div>`); return;
  }
  if (working) return;
  button.disabled = true;
  try {
    if (action === 'open-case') { if ($('#dialog').open) closeDialog(); await openCase(button.dataset.id); }
    if (action === 'refresh-detail') { await loadData(); await openCase(detail.user.id); announce(t('refreshSuccess')); }
    if (action === 'refresh') { await loadData(); announce(t('refreshSuccess')); }
    if (action === 'notifications' || action === 'refresh-notifications') { notifications = await allPages(`/notifications/${actor.id}`); renderNotifications(); showView('notifications'); if (action === 'refresh-notifications') announce(t('refreshSuccess')); }
    if (action === 'notification-drawer') {
      notifications = await allPages(`/notifications/${actor.id}`); renderNotifications();
      openDialog(t('notifications'), '<ul id="drawer-list" class="notification-list"></ul>', button);
      $('#dialog').classList.add('drawer'); renderNotifications();
    }
    if (action === 'mark-read') {
      const containerId = button.closest('ul').id;
      await api(`/notifications/${button.dataset.id}/read`,{method:'PATCH',body:'{}'});
      notifications.find(n => n.id === Number(button.dataset.id)).is_read = true;
      const index = notifications.findIndex(n => n.id === Number(button.dataset.id));
      renderNotifications(); $$(`#${containerId} .notification [data-action="open-case"]`)[index]?.focus(); announce(t('readSuccess'));
    }
    if (action === 'extend') { const result = await api('/auth/refresh',{method:'POST',body:'{}'}); expiresAt = new Date(result.expires_at); $('#session-warning').hidden = true; focusHeading(); announce(t('sessionExtended')); }
    if (action === 'confirm-logout') {
      for (const issued of issuedTokens) {
        try { await api('/auth/logout',{method:'POST',body:'{}',headers:{Authorization:`Bearer ${issued}`},background:true}); }
        catch (error) { if (error.status !== 401 && error.status !== 403) throw error; }
      }
      issuedTokens.clear(); demoControllerToken = null;
      closeDialog(); token = null; actor = null; expiresAt = null; users = []; notifications = []; detail = null;
      $('#sidebar').hidden = true; $('#logout').hidden = true; $('#session-warning').hidden = true;
      $('#notification-bell').hidden = true; if ($('#actor-control')) $('#actor-control').hidden = true;
      $('#case-list').innerHTML = ''; $('#detail-view').innerHTML = ''; $('#notification-list').innerHTML = ''; $('#login-form').reset(); clearErrors($('#login-form')); $('#global-error').hidden = true;
      showView('login'); $('#login-email').focus(); announce(t('signedOut'));
    }
  } catch (error) { showError(error); if ($('#dialog').open && action === 'confirm-logout') closeDialog(); }
  finally { button.disabled = false; }
}

document.addEventListener('click',event => {
  const button = event.target.closest('[data-action]');
  if (button) { event.preventDefault(); act(button).catch(showError); }
  const errorLink = event.target.closest('.form-errors a');
  if (errorLink) { event.preventDefault(); document.getElementById(errorLink.hash.slice(1))?.focus(); }
});
$('#language').addEventListener('click',() => { language = language === 'fr' ? 'en':'fr'; remember('language',language); translate(); });
document.addEventListener('change',event => {
  if (['reading-space','high-contrast'].includes(event.target.id)) {
    document.documentElement.classList.toggle(event.target.id,event.target.checked); remember(event.target.id,String(event.target.checked));
  }
  if (event.target.id === 'text-scale') {
    document.documentElement.classList.remove('large-text','text-115');
    document.documentElement.classList.toggle('large-text',event.target.value === '125');
    document.documentElement.classList.toggle('text-115',event.target.value === '115');
    remember('text-scale',event.target.value);
  }
});
setInterval(() => {
  if (!actor || !expiresAt) return;
  const remaining = expiresAt - new Date();
  const warning = $('#session-warning');
  if (remaining < 300000 && warning.hidden) { warning.hidden = false; announce(t('sessionWarning')); }
}, 30000);
for (const key of ['reading-space','high-contrast']) document.documentElement.classList.toggle(key,stored(key) === 'true');
document.documentElement.classList.toggle('large-text',stored('text-scale') === '125' || stored('large-text') === 'true');
document.documentElement.classList.toggle('text-115',stored('text-scale') === '115');
translate();
