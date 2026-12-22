/**
 * Parcours de bout en bout dans le navigateur (Playwright).
 * Le serveur est démarré par playwright.config.js (npm start) avec une base neuve.
 * Chaque parcours utilise sa propre carte (e-mail unique) pour rester indépendant des autres.
 */

const { test, expect } = require('@playwright/test');

let counter = 0;
function uniqueEmail(prefix) {
  counter += 1;
  return `${prefix}-${Date.now()}-${counter}@test.tn`;
}

async function topUp(page, email, amount) {
  await page.getByLabel('Votre e-mail').fill(email);
  await page.getByLabel('Montant de la recharge').fill(String(amount));
  await page.getByRole('button', { name: 'Recharger' }).click();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('list', { name: 'Menu' }).getByRole('listitem')).toHaveCount(4);
});

test('Parcours 1 : créer sa carte par une recharge puis consulter son solde', async ({ page }) => {
  const email = uniqueEmail('recharge');

  await page.getByLabel('Votre e-mail').fill(email);
  await page.getByRole('button', { name: 'Voir mon solde' }).click();
  await expect(page.getByTestId('balance')).toHaveText('Solde : aucune carte');

  await topUp(page, email, 15);
  await expect(page.getByRole('status')).toHaveText('Recharge effectuée : 15.00 TND');
  await expect(page.getByTestId('balance')).toHaveText('Solde : 15.00 TND');

  await page.reload();
  await page.getByLabel('Votre e-mail').fill(email.toUpperCase());
  await page.getByRole('button', { name: 'Voir mon solde' }).click();
  await expect(page.getByTestId('balance')).toHaveText('Solde : 15.00 TND');
});

test('Parcours 2 : commander pizza + café avec ETU10, le solde affiché est mis à jour', async ({ page }) => {
  const email = uniqueEmail('commande');
  await topUp(page, email, 10);
  await expect(page.getByTestId('balance')).toHaveText('Solde : 10.00 TND');

  await page.getByLabel('Quantité Pizza').fill('1');
  await page.getByLabel('Quantité Café').fill('1');
  await page.getByLabel('Code promo').fill('ETU10');
  await page.getByRole('button', { name: 'Commander' }).click();

  await expect(page.getByRole('status')).toHaveText(/^Commande \d+ confirmée, total 5\.85 TND$/);
  await expect(page.getByTestId('balance')).toHaveText('Solde : 4.15 TND');
});

test("Parcours 3 : une commande refusée affiche l'erreur renvoyée par l'API", async ({ page }) => {
  const email = uniqueEmail('refus');
  await topUp(page, email, 5);
  await expect(page.getByTestId('balance')).toHaveText('Solde : 5.00 TND');

  await page.getByLabel('Quantité Pizza').fill('1');
  await page.getByRole('button', { name: 'Commander' }).click();

  await expect(page.getByRole('status')).toHaveText('Solde insuffisant');
  await expect(page.getByTestId('balance')).toHaveText('Solde : 5.00 TND');
});

test('Parcours 4 : une recharge refusée (montant hors limites) affiche le message de l’API', async ({ page }) => {
  await topUp(page, uniqueEmail('montant'), 25);
  await expect(page.getByRole('status')).toHaveText('Montant invalide');
});
