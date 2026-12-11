import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

function nativeTargetPrepPlugin(isNativeTarget: boolean): Plugin {
  const virtualId = 'virtual:pwa-register';
  const resolvedVirtualId = `\0${virtualId}`;
  return {
    name: 'lingolive-native-target-prep',
    resolveId(id) {
      if (isNativeTarget && id === virtualId) {
        return resolvedVirtualId;
      }
      return null;
    },
    load(id) {
      if (isNativeTarget && id === resolvedVirtualId) {
        return 'export function registerSW() { return async () => {}; }';
      }
      return null;
    },
    async closeBundle() {
      if (!isNativeTarget) {
        return;
      }
      const fsMod = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as {
        rmSync?: (path: string, opts: { force: boolean }) => void;
      };
      fsMod.rmSync?.('dist/_headers', { force: true });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_');
  const target = (env.VITE_TARGET || 'web').trim();
  const isNativeTarget = target === 'capacitor' || target === 'tauri';

  return {
    build: {
      rollupOptions: {
        output: {
          // Stage-only locale fragments (`src/locales/lazy/stage.ts`) get their own chunk so the
          // StageScreen chunk budget (`scripts/check-bundle.mjs`) keeps measuring Stage code.
          manualChunks(id) {
            return /\/src\/locales\/vi\/(?:retellMask|shortcuts|stageMic|uxMic|uxStage)\.json$/.test(
              id,
            )
              ? 'locale-stage'
              : undefined;
          },
        },
      },
    },
    define: {
      'import.meta.env.VITE_APP_VERSION': JSON.stringify(pkg.version ?? '0.3.0'),
      'import.meta.env.VITE_TARGET': JSON.stringify(target),
    },
    plugins: [
      react(),
      tailwindcss(),
      nativeTargetPrepPlugin(isNativeTarget),
      VitePWA({
        disable: isNativeTarget,
        registerType: 'prompt',
        injectRegister: false,
        manifest: {
          lang: 'vi',
          name: 'LingoLive',
          short_name: 'LingoLive',
          description: 'Luyện nói ngoại ngữ thời gian thực cùng Gemini Live',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          background_color: '#f6f0e4',
          theme_color: '#f6f0e4',
          // Launcher shortcuts only pre-select a screen (`parseDeepLink`); starting a session still
          // needs a tap (`ADR-002`).
          shortcuts: [
            {
              name: 'Nói ngay',
              short_name: 'Nói ngay',
              description: 'Mở tab Nói để bắt đầu buổi luyện nói',
              url: '/?tab=speak',
              icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Ôn lỗi',
              short_name: 'Ôn lỗi',
              description: 'Mở Sổ lỗi trong tab Ôn tập',
              url: '/?screen=review&tab=mistakes',
              icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
            },
          ],
          icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            {
              src: '/icons/icon-maskable-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: '/icons/icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest,woff2,wav}'],
          globIgnores: ['404.html'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/worklets\//, /^\/packs\//],
          runtimeCaching: [
            {
              urlPattern: ({ sameOrigin, url }) => sameOrigin && url.pathname.startsWith('/packs/'),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'lingo-packs-cache-v2',
                networkTimeoutSeconds: 4,
                expiration: {
                  maxEntries: 128,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
              },
            },
            {
              urlPattern: ({ sameOrigin, url }) =>
                sameOrigin && url.pathname === '/worklets/pcm-processor.js',
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'lingo-worklets-cache',
                expiration: {
                  maxEntries: 4,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
              },
            },
          ],
        },
      }),
    ],
  };
});
