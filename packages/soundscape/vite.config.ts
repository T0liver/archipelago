import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  build: {
    lib: {
      entry: resolve(__dirname, 'src/index.ts'),
      name: 'ArchipelagoSoundscape',
      formats: ['es'],
      fileName: 'index',
    },
    rollupOptions: {
      external: ['@archipelago/schema'],
    },
  },
});
