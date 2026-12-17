import { defineConfig } from 'vite';

// Une page par jeu, plus l'arène.
export default defineConfig({
  base: './',
  build: { rollupOptions: { input: ['index.html', 'orbita.html', 'prisma.html', 'liana.html', 'abyssa.html', 'deriva.html', 'korona.html'] } },
});
