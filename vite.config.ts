import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
import { previewProject } from './api/staff-accounts.ts';

export default defineConfig(() => {
  // A preview without its own settings uses the separate test project, never the live records.
  if (process.env.VERCEL_ENV === 'preview' && !process.env.VITE_SUPABASE_URL) {
    process.env.VITE_SUPABASE_URL = previewProject.url;
    process.env.VITE_SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY = previewProject.key;
  }
  return {
    base: '/',
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
