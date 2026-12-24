import type { CapacitorConfig } from '@capacitor/cli';

// Android / iOS app of More Shop. The app ships the same web build (`npm run build:app` → dist/).
const config: CapacitorConfig = {
  appId: 'app.moreshop.pos',
  appName: 'More Shop',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'native',
      initialViewportFitValueHint: 'auto',
      style: 'LIGHT',
    },
  },
};

export default config;
