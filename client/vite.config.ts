import path from 'node:path';
import { defineConfig, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * The dev server marks every file "check again each time", so a phone asks the laptop for
 * each dish photo again whenever a screen opens. Photos change rarely: let the phone keep
 * them for a day. (Replace a photo under a new name, or bump the service worker's VERSION.)
 */
function cacheDishPhotos(): Plugin {
  const setHeader: Connect.NextHandleFunction = (req, res, next) => {
    if (req.url?.startsWith('/dishes/')) res.setHeader('Cache-Control', 'public, max-age=86400');
    next();
  };
  return {
    name: 'smartdine-cache-dish-photos',
    configureServer: (server) => void server.middlewares.use(setHeader),
    configurePreviewServer: (server) => void server.middlewares.use(setHeader),
  };
}

export default defineConfig({
  envDir: '..',
  plugins: [react(), tailwindcss(), cacheDishPhotos()],
  resolve: {
    alias: {
      '@data': path.resolve(__dirname, '../data'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-motion': ['motion'],
          'vendor-supabase': ['@supabase/supabase-js'],
          'vendor-icons': ['lucide-react'],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.SMARTDINE_API_PROXY || 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
