const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;

const password = 'Browser-test-password-123!';
let sessions = {};
test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ request }) => {
  for (const role of ['hr', 'it', 'manager.us', 'manager.de']) {
    const response = await request.post('/api/auth/login', { data: { email: `${role}@example.com`, password } });
    expect(response.ok()).toBeTruthy();
    sessions[role] = await response.json();
  }
});

async function login(page, role = 'hr') {
  // Reuse real sessions to avoid hitting the intentional 10-login rate limit.
  await page.route('**/api/auth/login', route => route.fulfill({ json: sessions[role] }));
  await page.goto('/');
  await page.locator('#login-form').getByLabel('Adresse e-mail', { exact: true }).fill(`${role}@example.com`);
  await page.locator('#login-form').getByLabel('Mot de passe', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Vos dossiers, en mouvement.' })).toBeVisible();
}

async function scan(page, label) {
  const report = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  await test.info().attach(`axe-${label}`, { body: JSON.stringify({ label, violations: report.violations, incomplete: report.incomplete, passes: report.passes.length }, null, 2), contentType: 'application/json' });
  expect(report.violations, `${label}: ${report.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(', ')}`).join('\n')}`).toEqual([]);
}

test('login: skip link, labels, errors and keyboard dialog', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Aller au contenu principal' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await scan(page, 'login');
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
  await expect(page.locator('#login-form .form-errors')).toBeFocused();
  await expect(page.locator('#login-email')).toHaveAttribute('aria-invalid', 'true');
  await page.locator('.form-errors a').first().click();
  await expect(page.locator('#login-email')).toBeFocused();
  await scan(page, 'login validation');
  const help = page.getByRole('button', { name: 'Aide', exact: true });
  await help.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await scan(page, 'help');
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.querySelector('#dialog').contains(document.activeElement))).toBeTruthy();
  }
  await page.keyboard.press('Escape');
  await expect(help).toBeFocused();
  await help.click();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: 'Fermer' })).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(help).toBeFocused();
});

test('dashboard, search, preferences, English and reflow', async ({ page }) => {
  await login(page);
  await scan(page, 'dashboard');
  await page.getByLabel('Rechercher un nom ou une adresse e-mail').fill('no-such-person');
  await expect(page.getByRole('heading', { name: 'Aucun dossier à afficher' })).toBeVisible();
  await page.getByRole('button', { name: 'Effacer les filtres' }).click();
  await expect(page.locator('#case-list > li')).toHaveCount(4);
  await page.getByRole('button', { name: 'Affichage', exact: true }).click();
  await page.getByLabel('Taille du texte').selectOption('125');
  await page.getByLabel('Renforcer les contrastes').check();
  await scan(page, 'display settings');
  await page.keyboard.press('Escape');
  for (const width of [1280, 768, 375, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow at ${width}`).toBeTruthy();
  }
  await scan(page, '320px with large text and high contrast');
  await page.getByRole('button', { name: 'Switch to English' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { name: 'Keep every journey moving.' })).toBeVisible();
  await scan(page, 'English');
  await page.screenshot({ path: 'test-results/mobile-dashboard.png', fullPage: true });
});

test('requester sees an IT decision without manually refreshing', async ({ page, request }) => {
  await page.clock.install();
  await login(page);
  await page.locator('#case-list button[data-action="open-case"][data-id="5"]').click();
  await expect(page.locator('#detail-view .page-heading .badge')).toContainText('En cours — décision IT en attente');
  const response = await request.post('/api/workflow/5/hardware-check', {
    headers: { Authorization: `Bearer ${sessions.it.access_token}` },
    data: { is_available: true, comment: 'Equipment confirmed for the start date' }
  });
  expect(response.ok()).toBeTruthy();
  await page.clock.fastForward(30000);
  await expect(page.locator('#detail-view .page-heading .badge')).toContainText('Approuvé — prêt à activer');
  await expect(page.locator('#live-status')).toContainText('Mise à jour du dossier');
});

test('IT rejection requires a reason and is visible in the requester timeline', async ({ browser }) => {
  const context = await browser.newContext();
  const hr = await context.newPage();
  const name = 'Rejected Accessible';
  const email = `rejected-${Date.now()}@example.com`;
  await login(hr);
  await hr.getByRole('button', { name: 'Nouvelle arrivée' }).click();
  await hr.getByLabel('Nom complet', { exact: true }).fill(name);
  await hr.getByRole('dialog').getByLabel('Adresse e-mail', { exact: true }).fill(email);
  await hr.getByLabel('Manager responsable').selectOption('4');
  await hr.getByLabel('Date et heure d’arrivée').fill('2027-01-01T09:00');
  await hr.getByRole('button', { name: 'Créer la demande' }).click();
  await expect(hr.getByRole('heading', { name })).toBeVisible();

  const it = await context.newPage();
  await login(it, 'it');
  await it.getByRole('button', { name: `Ouvrir le dossier : ${name}`, exact: true }).click();
  await it.getByRole('button', { name: 'Refuser la demande' }).click();
  await scan(it, 'rejection form');
  await it.getByRole('button', { name: 'Confirmer l’action' }).click();
  await expect(it.locator('#f-reason')).toHaveAttribute('aria-invalid', 'true');
  await scan(it, 'rejection validation');
  const reason = 'The requested access is outside the approved policy';
  await it.getByLabel('Motif de la décision').fill(reason);
  await it.getByLabel('J’ai vérifié le dossier et compris les conséquences.').check();
  await it.getByRole('button', { name: 'Confirmer l’action' }).click();
  await expect(it.locator('#detail-view .page-heading .badge')).toContainText('Refusée');
  await expect(it.locator('#detail-view .timeline')).toContainText(reason);

  await hr.locator('#detail-view [data-action="dashboard"]').click();
  await hr.locator('#dashboard-view [data-action="refresh"]').click();
  await hr.getByRole('button', { name: `Ouvrir le dossier : ${name}`, exact: true }).click();
  await expect(hr.locator('#detail-view .timeline')).toContainText(reason);
  await context.close();
});

test('full HR, IT, manager journey with accessible forms and notifications', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await login(page);
  await page.getByRole('button', { name: 'Nouvelle arrivée' }).click();
  await scan(page, 'new arrival');
  await page.getByRole('button', { name: 'Créer la demande' }).click();
  await expect(page.locator('#action-form .form-errors')).toBeFocused();
  await scan(page, 'arrival validation');
  await page.getByLabel('Nom complet', { exact: true }).fill('Camille Accessible');
  await page.getByRole('dialog').getByLabel('Adresse e-mail', { exact: true }).fill(`accessible-${Date.now()}@example.com`);
  await page.getByLabel('Manager responsable').selectOption('4');
  await page.getByLabel('Date et heure d’arrivée').fill('2026-01-01T09:00');
  await page.getByRole('button', { name: 'Créer la demande' }).click();
  await expect(page.getByRole('heading', { name: 'Camille Accessible' })).toBeFocused();
  await scan(page, 'detail');
  await page.screenshot({ path: 'test-results/desktop-detail.png', fullPage: true });
  await page.close();
  const it = await context.newPage();
  await login(it, 'it');
  await it.getByRole('button', { name: 'Ouvrir le dossier : Camille Accessible', exact: true }).click();
  await it.getByRole('button', { name: 'Vérifier le matériel' }).click();
  await it.getByLabel('Le matériel est-il disponible ?').selectOption('false');
  await it.getByLabel('Commentaire (facultatif)').fill('Ordinateur à commander');
  await scan(it, 'hardware check');
  await it.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(it.locator('#detail-view .page-heading .badge')).toContainText('Matériel en attente');
  await it.getByRole('button', { name: 'Confirmer la réception du matériel' }).click();
  await it.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await it.getByRole('button', { name: 'Activer le compte', exact: true }).click();
  await it.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(it.locator('#detail-view .page-heading .badge')).toContainText('Actif');
  await it.close();
  const hr = await context.newPage();
  await login(hr);
  await hr.getByRole('button', { name: 'Ouvrir le dossier : Camille Accessible', exact: true }).click();
  await hr.getByRole('button', { name: 'Préparer le départ' }).click();
  await hr.getByLabel('Date et heure de départ').fill('2026-12-03T12:00');
  await hr.getByLabel('Plan de conservation').selectOption('STANDARD');
  await hr.getByLabel('Base légale RGPD').selectOption('6(1)(f)');
  await hr.getByLabel('Finalité de conservation').fill('Clôture administrative et continuité opérationnelle');
  await hr.getByRole('button', { name: 'Confirmer l’action' }).click();
  await expect(hr.getByRole('dialog').locator('[name=acknowledge]')).toHaveAttribute('aria-invalid','true');
  await hr.getByLabel('J’ai vérifié le dossier et compris les conséquences.').check();
  await scan(hr, 'offboarding confirmation');
  await hr.getByRole('button', { name: 'Confirmer l’action' }).click();
  await expect(hr.locator('#detail-view .page-heading .badge')).toContainText('Départ planifié');
  await hr.getByRole('button', { name: 'Simuler la prise d’effet du départ (démo)' }).click();
  await hr.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(hr.locator('#detail-view .page-heading .badge')).toContainText('Suivi messagerie');
  await hr.getByRole('button', { name: 'Simuler le rappel J−3 (démo)' }).click();
  await hr.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(hr.locator('#detail-view .page-heading .badge')).toContainText('Clôture à confirmer');
  await hr.close();
  const it2 = await context.newPage();
  await login(it2, 'it');
  await it2.getByRole('button', { name: 'Ouvrir le dossier : Camille Accessible', exact: true }).click();
  await it2.getByRole('button', { name: 'Confirmer ma partie de la clôture' }).click();
  await it2.getByLabel('J’ai vérifié le dossier et compris les conséquences.').check();
  await it2.getByRole('button', { name: 'Confirmer l’action' }).click();
  await expect(it2.locator('#detail-view .page-heading .badge')).toContainText('Clôture à confirmer');
  await it2.close();
  const manager = await context.newPage();
  await login(manager, 'manager.us');
  await manager.getByRole('button', { name: 'Ouvrir le dossier : Camille Accessible', exact: true }).click();
  await manager.getByRole('button', { name: 'Confirmer ma partie de la clôture' }).click();
  await manager.getByLabel('J’ai vérifié le dossier et compris les conséquences.').check();
  await manager.getByRole('button', { name: 'Confirmer l’action' }).click();
  await expect(manager.locator('#detail-view .page-heading .badge')).toContainText('Clôturé');
  await manager.locator('nav [data-action=notifications]').click();
  await scan(manager, 'notifications');
  await manager.getByRole('button', { name: 'Marquer comme lue' }).first().click();
  await expect(manager.locator('#live-status')).toHaveText('Notification marquée comme lue.');
  await context.close();
});

test('expired session preserves the form and offers reauthentication', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: 'Nouvelle arrivée' }).click();
  await page.getByLabel('Nom complet', { exact: true }).fill('Saisie conservée');
  await page.getByRole('dialog').getByLabel('Adresse e-mail', { exact: true }).fill('preserved@example.com');
  await page.getByLabel('Manager responsable').selectOption('4');
  await page.getByLabel('Date et heure d’arrivée').fill('2026-01-01T09:00');
  await page.route('**/api/workflow/onboard', route => route.fulfill({ status: 401, json: {error:{code:'unauthorized'}} }));
  await page.getByRole('button', { name: 'Créer la demande' }).click();
  await expect(page.locator('#reauth-dialog')).toBeVisible();
  await scan(page, 'reauthentication');
  await page.locator('#reauth-password').fill(password);
  await page.locator('#reauth-form button[type=submit]').click();
  await expect(page.locator('#reauth-dialog')).not.toBeVisible();
  await expect(page.locator('#f-full_name')).toHaveValue('Saisie conservée');
});

test('demo actor switching, drawer, dark mode and reading spacing', async ({ page }) => {
  await login(page);
  await page.getByLabel('Acteur de démonstration').selectOption('it@example.com');
  await expect(page.locator('#identity')).toContainText('Alex IT');
  await page.getByLabel('Acteur de démonstration').selectOption('manager.us@example.com');
  await expect(page.locator('html')).toHaveAttribute('lang','en');
  await expect(page.locator('#identity')).toContainText('Taylor New York');
  await expect(page.getByRole('button', {name:'New arrival',exact:true})).not.toBeVisible();
  await page.locator('#notification-bell').click();
  await expect(page.locator('#dialog')).toHaveClass('drawer');
  await scan(page,'notification drawer');
  await page.keyboard.press('Escape');
  await expect(page.locator('#notification-bell')).toBeFocused();
  await page.getByLabel('Demo actor').selectOption('employee3@example.com');
  await expect(page.locator('html')).toHaveAttribute('lang','fr');
  await expect(page.locator('#case-list > li')).toHaveCount(1);
  await page.locator('#case-list [data-action="open-case"]').click();
  await expect(page.getByRole('heading', { name: 'Vos premiers pas' })).toBeVisible();
  await scan(page,'employee first steps');
  await page.getByLabel('Acteur de démonstration').selectOption('hr@example.com');
  await expect(page.locator('#identity')).toContainText('Camille RH');
  await page.emulateMedia({ colorScheme:'dark', reducedMotion:'reduce' });
  await scan(page,'dark dashboard');
  await page.getByRole('button',{name:'Affichage',exact:true}).click();
  await page.getByLabel('Taille du texte').selectOption('125');
  await page.getByLabel('Espacement de lecture renforcé').check();
  await page.getByLabel('Renforcer les contrastes').check();
  await scan(page,'dark high-contrast preferences');
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:320,height:900});
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await scan(page,'dark mobile with reading spacing');
});

test('new arrival can be entered and cancelled entirely with keyboard', async ({ page }) => {
  await login(page);
  // Start at the heading that receives focus after login and reach the next action.
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button',{name:'Nouvelle arrivée'})).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#dialog-title')).toBeFocused();
  await page.keyboard.press('Tab'); // Close button.
  await page.keyboard.press('Tab'); // Full name.
  await expect(page.locator('#f-full_name')).toBeFocused();
  await page.keyboard.type('Keyboard User');
  await page.keyboard.press('Tab');
  await expect(page.locator('#f-email')).toBeFocused();
  await page.keyboard.type('keyboard@example.com');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button',{name:'Nouvelle arrivée'})).toBeFocused();
});
