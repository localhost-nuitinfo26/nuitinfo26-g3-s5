const legacy = require('./playwright.config.cjs');
module.exports = {
  ...legacy,
  testDir: './tests/react',
  timeout: 90000,
  reporter: [['list'], ['json', { outputFile: 'test-results/react-results.json' }]],
  use: { ...legacy.use, reducedMotion: 'reduce' },
  webServer: { ...legacy.webServer, env: { FRONTEND_ENABLED: 'true' } },
};
