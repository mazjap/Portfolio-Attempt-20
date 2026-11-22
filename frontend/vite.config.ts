import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // With `npm run dev -- --host`, phones on the same network can open the site by the Mac's
    // Bonjour name (http://<name>.local:5173). Vite blocks unknown hostnames otherwise.
    allowedHosts: ['.local'],
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/media': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
