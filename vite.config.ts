import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_');
  const isNativeTarget = env.VITE_TARGET === 'capacitor' || env.VITE_TARGET === 'tauri';

  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        disable: isNativeTarget,
        registerType: 'prompt',
        injectRegister: 'script-defer',
        manifest: {
          lang: 'vi',
          name: 'LingoLive',
          short_name: 'LingoLive',
          description: 'Luyện nói ngoại ngữ thời gian thực cùng Gemini Live',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          background_color: '#0B0F17',
          theme_color: '#0B0F17',
          icons: [
            {
              src: '/icons/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any maskable',
            },
            {
              src: '/icons/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/worklets\//, /^\/packs\//],
        },
      }),
    ],
  };
});
