import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4310',
      '/media': 'http://localhost:4310',
      '/mcp': 'http://localhost:4310',
      '/health': 'http://localhost:4310',
    },
  },
});
