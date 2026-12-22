const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: 'tests/e2e',
  // Sous-dossiers : dans Docker, test-results/ et playwright-report/ sont les seuls dossiers
  // inscriptibles (points de montage) et Playwright doit pouvoir vider son dossier de sortie.
  outputDir: 'test-results/run',
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report/html' }]],
  use: {
    baseURL: 'http://localhost:3000',
    screenshot: 'only-on-failure',
    // Sur votre poste : le navigateur Edge déjà installé.
    // Dans GitHub Actions (variable CI définie) : le Chromium installé par Playwright.
    channel: process.env.CI ? undefined : 'msedge',
  },
  webServer: {
    command: 'npm start',
    url: 'http://localhost:3000/menu',
    reuseExistingServer: false,
  },
});
