import type { Plugin } from 'vite';
import { defineConfig } from 'vite';

const ALLOWED_PLATFORMS = new Set(['standalone', 'itch', 'crazygames', 'poki']);

function resolveBuildPlatform(): string {
  const raw = process.env.VITE_PLATFORM ?? 'standalone';
  if (!ALLOWED_PLATFORMS.has(raw)) {
    throw new Error(`未対応の VITE_PLATFORM です: ${raw}`);
  }
  return raw;
}

function injectPlatformSdkPlugin(platform: string): Plugin {
  const sdkTags: Record<string, string> = {
    crazygames:
      '    <script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>',
    poki: '    <script src="https://game-cdn.poki.com/scripts/v2/poki-sdk.js"></script>',
  };
  const tag = sdkTags[platform];
  return {
    name: 'inject-platform-sdk',
    transformIndexHtml(html) {
      if (!tag) {
        return html;
      }
      return html.replace('</head>', `${tag}\n  </head>`);
    },
  };
}

export default defineConfig(() => {
  const platform = resolveBuildPlatform();
  return {
    base: './',
    define: {
      'import.meta.env.VITE_PLATFORM': JSON.stringify(platform),
    },
    plugins: [injectPlatformSdkPlugin(platform)],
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
  };
});
