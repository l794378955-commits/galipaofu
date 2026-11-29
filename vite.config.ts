import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: { '/api': 'http://127.0.0.1:8787' },
    fs: { deny: ['.git', '**/.git/**', '**/*.pem', '**/*.key', '**/HANDOFF.md', '**/tests/**', '.env', '.env.*', '**/private-data/**', '**/private-media/**', '**/server/**', '**/scripts/**', '**/_analysis/**', '**/docs/**', '**/prototype/**'] }
  }
});
