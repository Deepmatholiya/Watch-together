import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // hls.js is ~580 kB but only loaded on demand for .m3u8 links.
  build: { chunkSizeWarningLimit: 700 },
  server: {
    port: 5173,
    strictPort: true,
    host: true,
    proxy: {
      // In dev, the client talks to the sync server through Vite, so it's all one origin.
      '/socket.io': { target: 'http://localhost:3001', ws: true },
    },
  },
});
