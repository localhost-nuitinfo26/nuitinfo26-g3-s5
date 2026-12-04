import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig(({ mode }) => {
  const apiOrigin = loadEnv(mode, '.', 'PARCOURS_').PARCOURS_API_ORIGIN || 'http://127.0.0.1:5000';
  return { plugins: [react(), tailwindcss()], server: { proxy: { '/api': apiOrigin } } };
});
