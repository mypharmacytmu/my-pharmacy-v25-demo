import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  base: '/my-pharmacy-v25-demo/',
  build: {
    rollupOptions: {
      input: {
        game: resolve('index.html'),
        admin: resolve('admin/index.html'),
      },
    },
  },
});
