import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    host: '127.0.0.1',
    port: 8765,
    strictPort: true,
    headers: {
      'Cross-Origin-Resource-Policy': 'cross-origin',
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 8765,
    strictPort: true,
    headers: {
      'Cross-Origin-Resource-Policy': 'cross-origin',
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
