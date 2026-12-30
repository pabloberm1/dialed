import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// GitHub Pages serves the app from /<repo>/; set BASE=/dialed/ in the Pages workflow.
export default defineConfig({
  base: process.env.BASE ?? '/',
  plugins: [react()],
  server: { port: 5199 },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
} as any);
