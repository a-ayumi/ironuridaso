import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    outDir: 'dist',
    sourcemap: false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-three-core',
              test: /node_modules[\\/]three[\\/]build[\\/]three\.core/,
              priority: 30,
            },
            {
              name: 'vendor-three',
              test: /node_modules[\\/]three/,
              priority: 20,
            },
            {
              name: 'vendor-zod',
              test: /node_modules[\\/]zod/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
});
