import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';
import {sentryVitePlugin} from '@sentry/vite-plugin';

export default defineConfig(() => {
  const rootDir = import.meta.dirname;
  const rawBase = process.env.VITE_BASE_PATH || '/';
  const basePath = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  const withBase = (asset: string) => `${basePath}${asset}`;

  return {
    base: basePath,
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: basePath,
          name: 'Heimdal — Command Center',
          short_name: 'Heimdal',
          description:
            'Focus-first personal command center uniting academics, ventures, client pipeline, personal wellness, and an idea waitlist incubator.',
          theme_color: '#040B1C',
          background_color: '#040B1C',
          display: 'standalone',
          start_url: basePath,
          scope: basePath,
          icons: [
            {
              src: withBase('pwa-192x192.png'),
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: withBase('pwa-512x512.png'),
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: withBase('pwa-maskable-512x512.png'),
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          cacheId: 'heimdal-pwa-v3',
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: ['**/assets/aistudio/image_43d75bbd.png'],
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          navigateFallbackDenylist: [/^\/api\//, /^\/llms\.txt$/, /^\/agents\.json$/, /^\/\.well-known\//],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'classic',
        },
      }),
      // When HMR is disabled (e.g., AI Studio preview with DISABLE_HMR=true),
      // vite-plugin-pwa's dev entry script calls import.meta.hot.send() on an
      // undefined transport. Guard the virtual module and strip the dev-sw
      // HMR bootstrap tag while keeping virtual:pwa-register + manifest active.
      (() => {
        let hmrDisabled = process.env.DISABLE_HMR === 'true';
        return [
          {
            name: 'pwa-no-hmr-virtual',
            apply: 'serve' as const,
            enforce: 'pre' as const,
            configResolved(config: {server: {hmr: boolean | object}}) {
              hmrDisabled = config.server.hmr === false || process.env.DISABLE_HMR === 'true';
            },
            resolveId(id: string) {
              if (
                hmrDisabled &&
                (id === '/@vite-plugin-pwa/pwa-entry-point-loaded' ||
                  id.endsWith('/@vite-plugin-pwa/pwa-entry-point-loaded'))
              ) {
                return '\0pwa-noop-dev-sw';
              }
              return undefined;
            },
            load(id: string) {
              if (hmrDisabled && id === '\0pwa-noop-dev-sw') {
                return 'export default function registerDevSW() {}';
              }
              return undefined;
            },
          },
          {
            name: 'pwa-no-hmr-html',
            apply: 'serve' as const,
            enforce: 'post' as const,
            configResolved(config: {server: {hmr: boolean | object}}) {
              hmrDisabled = config.server.hmr === false || process.env.DISABLE_HMR === 'true';
            },
            transformIndexHtml: {
              order: 'post' as const,
              handler(html: string) {
                if (!hmrDisabled) {
                  return html;
                }
                return html.replace(
                  /<script id="vite-plugin-pwa:register-dev-sw"[\s\S]*?<\/script>\s*/g,
                  ''
                );
              },
            },
          },
        ];
      })(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          // Provide SPA 404 fallback for GitHub Pages subpath & OAuth redirects
          const distIndex = path.resolve(distDir, 'index.html');
          const dist404 = path.resolve(distDir, '404.html');
          if (fs.existsSync(distIndex)) {
            fs.copyFileSync(distIndex, dist404);
          }
        },
      },
      ...(process.env.SENTRY_AUTH_TOKEN
        ? [
            sentryVitePlugin({
              org: 'trippleaisystems',
              project: 'heimdal-web',
              authToken: process.env.SENTRY_AUTH_TOKEN,
              sourcemaps: {
                filesToDeleteAfterUpload: ['./dist/**/*.map'],
              },
            }),
          ]
        : []),
    ],
    build: {
      sourcemap: process.env.SENTRY_AUTH_TOKEN ? ('hidden' as const) : false,
      chunkSizeWarningLimit: 900,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {name: 'vendor-three', test: /node_modules[\\/]three/},
              {name: 'vendor-supabase', test: /node_modules[\\/]@supabase/},
              {name: 'vendor-react', test: /node_modules[\\/](react|react-dom|scheduler)/},
            ],
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
