const { defineConfig } = require('@playwright/test');
const path = require('path');

module.exports = defineConfig({
  testDir: './tests/ui',
  fullyParallel: false,
  workers: 1,
  timeout: 60000,
  globalTeardown: require.resolve('./tests/ui/shutdown.cjs'),
  reporter: [['list'], ['json', { outputFile: 'test-results/results.json' }]],
  use: {
    baseURL: 'http://127.0.0.1:5011',
    channel: process.env.PLAYWRIGHT_CHANNEL || (process.platform === 'win32' ? 'msedge' : 'chromium'),
    headless: true,
    viewport: { width: 1440, height: 1000 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    env: { FRONTEND_ENABLED: 'false' },
    command: `"${path.join('.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')}" -m backend.tests.ui_server`,
    url: 'http://127.0.0.1:5011/api/health',
    reuseExistingServer: false,
    timeout: 30000,
  },
});
