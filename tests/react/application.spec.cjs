const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const password = 'Browser-test-password-123!';
const sessions = {};
test.describe.configure({ mode: 'serial' });
test.beforeAll(async ({ request }) => {
  for (const role of ['hr', 'it', 'manager.us', 'employee3']) {
    const response = await request.post('/api/auth/login', { data: { email: `${role}@example.com`, password } });
    expect(response.ok()).toBeTruthy(); sessions[role] = await response.json();
  }
});
async function enter(page, role = 'hr') {
  await page.addInitScript(session => { if (!sessionStorage.getItem('parcours-session')) sessionStorage.setItem('parcours-session', JSON.stringify(session)); }, sessions[role]);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Vos dossiers, en mouvement.' })).toBeVisible();
  if (role === 'hr') await expect(page.getByRole('button', { name: 'Nouvelle arrivée', exact: true })).toBeEnabled();
  await expect(page.getByLabel('Rechercher un nom ou une adresse e-mail')).toBeVisible();
}
async function scan(page, label) {
  const report = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  await test.info().attach(label, { body: JSON.stringify({ violations: report.violations, incomplete: report.incomplete }), contentType: 'application/json' });
  expect(report.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) })), label).toEqual([]);
}
async function open(page, name) { await page.getByLabel('Rechercher un nom ou une adresse e-mail').fill(name); await page.getByRole('button', { name: `Ouvrir le dossier · ${name}`, exact: true }).filter({ visible: true }).click(); await expect(page.getByRole('dialog')).toBeVisible(); }
async function close(page) { await page.getByRole('dialog').last().getByRole('button', { name: 'Fermer', exact: true }).click(); }
async function switchTo(page, email) { await page.locator('#actor-switch').selectOption(email); await expect(page.locator('#actor-switch')).toBeEnabled(); await expect(page.locator('#actor-switch')).toHaveValue(email); }
async function confirm(page, acknowledge = false) { const dialog = page.getByRole('dialog').last(); if (acknowledge) await dialog.getByLabel('J’ai vérifié le dossier').check(); await dialog.getByRole('button', { name: 'Confirmer l’action', exact: true }).click(); await expect(page.getByRole('dialog')).toHaveCount(1); }

test('real login, brand, responsive cards, keyboard, locale, accessibility and offline recovery', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('link[rel=icon]')).toHaveAttribute('href', '/images/flaktgroup-logo.webp');
  await expect(page.getByAltText('FläktGroup')).toBeVisible();
  await expect(page.getByAltText('FläktGroup')).toHaveJSProperty('naturalWidth', 472);
  await page.keyboard.press('Tab'); await expect(page.getByRole('link', { name: 'Aller au contenu principal' })).toBeFocused();
  await page.keyboard.press('Enter'); await expect(page.getByRole('main')).toBeFocused();
  const lifecycle = page.getByRole('list', { name: 'Étapes gérées par Parcours' });
  await expect(lifecycle).toContainText('Arrivée');
  await expect(lifecycle).toContainText('Accès');
  await expect(lifecycle).toContainText('Départ');
  await page.getByRole('button', { name: 'Switch to English' }).click();
  await expect(page.getByRole('list', { name: 'Stages managed by Parcours' })).toContainText('Departure');
  await page.getByRole('button', { name: 'Passer en français' }).click();
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await expect(lifecycle).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await scan(page, 'login');
  await page.getByLabel('Adresse e-mail', { exact: true }).fill('hr@example.com');
  await page.getByLabel('Mot de passe', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Vos dossiers, en mouvement.' })).toBeVisible();
  for (const width of [1440, 1024, 768, 390, 360]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect(page.getByRole('button', { name: 'Nouvelle arrivée', exact: true })).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    if (width < 1024) await expect(page.getByRole('table')).not.toBeVisible();
    await scan(page, `dashboard-${width}`);
    await page.screenshot({ path: `test-results/react-dashboard-${width}.png`, fullPage: true });
  }
  await page.getByRole('button', { name: 'Ouvrir le menu' }).click();
  await expect(page.getByRole('dialog').getByAltText('FläktGroup')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Ouvrir le menu' })).toBeFocused();
  await page.getByRole('button', { name: 'Affichage', exact: true }).click();
  await page.getByLabel('Taille du texte').selectOption('125');
  await page.getByLabel('Renforcer les contrastes').check();
  await page.getByLabel('Espacement de lecture renforcé').check();
  for (let i=0;i<8;i++) { await page.keyboard.press('Tab'); expect(await page.evaluate(() => Boolean(document.activeElement.closest('dialog')))).toBeTruthy(); }
  await scan(page, 'preferences'); await page.keyboard.press('Escape');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await scan(page, 'mobile-125-contrast-spacing');
  await page.getByRole('button', { name: 'Switch to English' }).click();
  await expect(page.getByRole('heading', { name: 'Keep every journey moving.' })).toBeVisible();
  await scan(page, 'english');
  await page.getByRole('button', { name: 'Passer en français' }).click();
  await page.getByLabel('Rechercher un nom ou une adresse e-mail').fill('no-matching-case');
  await expect(page.getByRole('heading', { name: 'Aucun dossier à afficher' })).toBeVisible();
  await page.getByRole('button', { name: 'Effacer les filtres', exact: true }).first().click();
  await page.context().setOffline(true);
  await expect(page.getByRole('button', { name: 'Nouvelle arrivée', exact: true })).toBeDisabled();
  await page.context().setOffline(false);
  await expect(page.getByRole('button', { name: 'Nouvelle arrivée', exact: true })).toBeEnabled();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Vos dossiers, en mouvement.' })).toBeVisible();
});

test('unknown API errors stay human-readable and the branded login remains available', async ({ page }) => {
  await page.route('**/api/config', route => route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: { code: 'http_error' } }) }));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Se connecter' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Une erreur est survenue.');
  await expect(page.getByRole('alert')).not.toContainText('http_error');
  await expect(page.getByAltText('FläktGroup')).toHaveJSProperty('naturalWidth', 472);
  await expect(page.getByAltText('Unité de traitement d’air dans un local technique')).toBeVisible();
  expect(await page.getByAltText('Unité de traitement d’air dans un local technique').evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
});

test('persisted lifecycle: create, CAPEX hold, resolve, activation, scheduled long retention, reminder and dual closure', async ({ page, request }) => {
  await enter(page); const name = 'Lifecycle UI Employee';
  await page.getByRole('button', { name: 'Nouvelle arrivée', exact: true }).click();
  await page.getByLabel('Nom complet').fill(name); await page.getByRole('dialog').getByLabel('Adresse e-mail', { exact: false }).fill('lifecycle-ui@example.com');
  await page.getByLabel('Manager responsable').selectOption('4');
  await page.getByLabel('Pays', { exact: false }).selectOption('USA');
  await expect(page.getByLabel('Fuseau horaire du collaborateur')).toHaveValue('America/New_York');
  await page.getByLabel('Date et heure d’arrivée').fill('2026-01-01T09:00');
  await scan(page, 'arrival-form');
  await page.getByRole('button', { name: 'Créer la demande', exact: true }).click();
  await expect(page.getByRole('dialog').getByText('En cours — décision IT en attente', { exact: true }).first()).toBeVisible();
  const tracker = page.getByRole('region', { name: 'Suivi de la demande' });
  await expect(tracker.getByRole('listitem').filter({ hasText: 'Envoyée' })).toContainText('Terminée');
  await expect(tracker.locator('[aria-current=step]')).toContainText('En cours');
  const list = await request.get('/api/users?role=EMPLOYEE', { headers: { Authorization: `Bearer ${sessions.hr.access_token}` } });
  const user = (await list.json()).find(user => user.email === 'lifecycle-ui@example.com'); expect(user).toBeTruthy();
  await close(page); await switchTo(page, 'it@example.com'); await open(page, name);
  await page.getByRole('button', { name: 'Vérifier le matériel', exact: true }).click();
  await page.getByLabel('Le matériel est-il disponible').selectOption('false');
  await page.getByRole('dialog').last().getByRole('button', { name: 'Confirmer l’action', exact: true }).click();
  await expect(page.locator('#f-comment')).toHaveAttribute('aria-invalid', 'true');
  await page.locator('#f-comment').fill('Laptop awaiting delivery from purchasing'); await confirm(page);
  await expect(page.getByText(/CAPEX-\d{4}-/).first()).toBeVisible();
  await expect(page.getByRole('region', { name: 'Suivi de la demande' }).locator('[aria-current=step]')).toContainText('En pause');
  await scan(page, 'hardware-hold');
  await page.getByRole('button', { name: 'Confirmer la réception du matériel', exact: true }).click(); await confirm(page);
  await page.getByRole('button', { name: 'Activer le compte', exact: true }).click(); await confirm(page);
  await expect(page.getByRole('dialog').getByAltText('FläktGroup')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Récapitulatif', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Suivi de la demande' }).locator('[aria-current=step]')).toContainText('Validée');
  await close(page); await page.reload(); await open(page, name);
  await expect(page.getByRole('dialog').getByText('Actif', { exact: true }).first()).toBeVisible();
  await close(page); await switchTo(page, 'hr@example.com'); await open(page, name);
  await page.getByRole('button', { name: 'Préparer le départ', exact: true }).click();
  await page.getByLabel('Date et heure de départ').fill('2027-01-15T17:00');
  await page.getByLabel('Plan de conservation').selectOption('LONG');
  await page.locator('#f-retention_days').selectOption('180');
  await page.getByLabel('Base légale RGPD').selectOption('6(1)(f)');
  await page.getByLabel('Finalité de conservation').fill('Limited administrative handover for this test case');
  await scan(page, 'retention-form'); await confirm(page, true);
  await page.getByRole('button', { name: 'Simuler la prise d’effet du départ (démo)', exact: true }).click(); await confirm(page, true);
  await page.getByRole('button', { name: 'Simuler le rappel J−3 (démo)', exact: true }).click(); await confirm(page);
  await close(page); await switchTo(page, 'it@example.com'); await open(page, name);
  await page.getByRole('button', { name: 'Confirmer ma partie de la clôture', exact: true }).click(); await confirm(page, true);
  await expect(page.getByText('Confirmation IT :', { exact: false }).first()).toContainText('Confirmée');
  await close(page); await switchTo(page, 'manager.us@example.com');
  await expect(page.getByRole('heading', { name: 'Keep every journey moving.' })).toBeVisible();
  await page.getByRole('button', { name: 'Passer en français' }).click(); await open(page, name);
  await page.getByRole('button', { name: 'Confirmer ma partie de la clôture', exact: true }).click(); await confirm(page, true);
  await expect(page.getByText('Dossier clôturé.', { exact: false }).first()).toBeVisible(); await scan(page, 'closed-case');
  const timeline = await request.get(`/api/users/${user.id}/timeline`, { headers: { Authorization: `Bearer ${sessions.hr.access_token}` } });
  const result = await timeline.json(); expect(result.user.status).toBe('CLOSED'); expect(result.user.mailbox_retention_days).toBe(180);
  expect(result.audit_logs.map(item => item.action)).toEqual(expect.arrayContaining(['HARDWARE_CHECK_FAILED','CAPEX_APPROVED','ACCOUNT_ACTIVATED','OFFBOARDING_SCHEDULED','CLOSURE_REMINDER_TRIGGERED','IT_CLOSURE_CONFIRMED','MANAGER_CLOSURE_CONFIRMED','ACCOUNT_CLOSED']));
  const inbox = await request.get('/api/notifications/4', { headers: { Authorization: `Bearer ${sessions['manager.us'].access_token}` } });
  expect((await inbox.json()).some(item => item.target_user_id === user.id && item.type === 'WARNING_CLOSURE')).toBeTruthy();
});

test('refusal persists; employee checklist and notification read survive reload', async ({ page, request }) => {
  await enter(page, 'it'); await open(page, 'Demo Employee 1');
  await page.getByRole('button', { name: 'Refuser la demande', exact: true }).click();
  await page.getByLabel('Motif de la décision').fill('Access scope must be reviewed by HR'); await confirm(page, true);
  await expect(page.getByText('La demande est refusée.', { exact: false })).toBeVisible(); await close(page);
  await switchTo(page, 'employee3@example.com'); await open(page, 'Demo Employee 3');
  await expect(page.getByRole('heading', { name: 'Vos premiers pas' })).toBeVisible();
  const step = page.getByRole('checkbox', { name: 'Vérifiez votre identifiant', exact: false }); await step.click(); await expect(step).toBeChecked();
  await scan(page, 'employee-checklist'); await close(page); await page.reload();
  // Reload preserves the real server-issued employee session.
  const checklist = await request.get('/api/users/7/checklist', { headers: { Authorization: `Bearer ${sessions.employee3.access_token}` } });
  expect((await checklist.json()).find(item => item.key === 'identity').completed).toBeTruthy();
  await switchTo(page, 'employee3@example.com'); await open(page, 'Demo Employee 3'); await expect(step).toBeChecked(); await close(page);
  await page.getByRole('button', { name: /Ouvrir les notifications/ }).click();
  const mark = page.getByRole('button', { name: 'Marquer comme lue', exact: true }).first(); await mark.click();
  await expect(page.getByText('Lue · Récapitulatif', { exact: true }).first()).toBeVisible();
  await scan(page, 'notification-drawer');
});

test('approval, Standard retention and reauthentication preserve real form data', async ({ page, request }) => {
  const credentials = await request.post('/api/auth/login', { data: { email: 'hr@example.com', password } });
  const initialSession = await credentials.json();
  await page.addInitScript(session => { if (!sessionStorage.getItem('parcours-session')) sessionStorage.setItem('parcours-session', JSON.stringify(session)); }, initialSession);
  await page.goto('/');
  await page.getByRole('button', { name: 'Nouvelle arrivée', exact: true }).click();
  await page.getByLabel('Nom complet').fill('Recovery Employee');
  await page.locator('#f-email').fill('recovery-ui@example.com');
  await page.getByLabel('Manager responsable').selectOption('4');
  await page.getByLabel('Date et heure d’arrivée').fill('2026-01-01T09:00');
  await request.post('/api/auth/logout', { headers: { Authorization: `Bearer ${initialSession.access_token}` }, data: {} });
  await page.getByRole('button', { name: 'Créer la demande', exact: true }).click();
  await expect(page.getByRole('dialog').last().getByRole('heading', { name: 'Reconnectez-vous' })).toBeVisible();
  await page.getByRole('dialog').last().getByLabel('Mot de passe', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(page.getByLabel('Nom complet')).toHaveValue('Recovery Employee');
  await page.getByRole('button', { name: 'Créer la demande', exact: true }).click();
  await expect(page.getByRole('dialog').getByText('En cours — décision IT en attente', { exact: true }).first()).toBeVisible();
  await close(page); await switchTo(page, 'it@example.com'); await open(page, 'Recovery Employee');
  await page.getByRole('button', { name: 'Vérifier le matériel', exact: true }).click();
  await expect(page.getByLabel('Le matériel est-il disponible')).toHaveValue('true'); await confirm(page);
  await page.getByRole('button', { name: 'Activer le compte', exact: true }).click(); await confirm(page);
  await close(page); await switchTo(page, 'hr@example.com'); await open(page, 'Recovery Employee');
  await page.getByRole('button', { name: 'Préparer le départ', exact: true }).click();
  await page.getByLabel('Date et heure de départ').fill('2027-01-15T17:00');
  await expect(page.locator('#f-retention_days')).toHaveValue('30');
  await page.getByLabel('Base légale RGPD').selectOption('6(1)(f)');
  await page.getByLabel('Finalité de conservation').fill('Administrative handover with limited retention');
  await confirm(page, true);
  const users = await request.get('/api/users?role=EMPLOYEE', { headers: { Authorization: `Bearer ${sessions.hr.access_token}` } });
  const user = (await users.json()).find(user => user.email === 'recovery-ui@example.com');
  expect(user.status).toBe('OFFBOARDING_INITIATED'); expect(user.mailbox_retention_days).toBe(30);
  await close(page);
  // Actual transport failure: no synthetic frontend records or successful responses.
  await page.route('**/api/users?**', route => route.abort('failed'));
  await page.getByRole('button', { name: 'Actualiser', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.unroute('**/api/users?**'); await page.getByRole('button', { name: 'Réessayer', exact: true }).click();
  await expect(page.getByRole('alert')).not.toBeVisible();
});
