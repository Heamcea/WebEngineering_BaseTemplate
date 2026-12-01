import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
        configure(proxy) {
  proxy.on('proxyRes', (upstream, _request, downstream) => {
    if (!upstream.headers['content-type']?.startsWith('text/event-stream')) {
      return;
    }

    upstream.once('close', () => {
      if (!upstream.complete && !downstream.destroyed) {
        downstream.destroy();
      }
    });
  });
},
      },
    },
  },
});