import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.lingolive.app',
  appName: 'LingoLive',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    // targetSdk 35 forces edge-to-edge: let Capacitor inset the WebView so the header and the
    // bottom bar never sit under the status/navigation bars (`UX-XC-42`).
    adjustMarginsForEdgeToEdge: 'auto',
  },
  ios: {
    scheme: 'capacitor',
  },
  plugins: {
    CapacitorSQLite: {
      iosDatabaseLocation: 'Library/CapacitorDatabase',
      iosIsEncryption: false,
      androidIsEncryption: false,
    },
  },
};

export default config;
