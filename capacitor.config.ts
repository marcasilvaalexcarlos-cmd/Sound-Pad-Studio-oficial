import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.soundpadstudio.app',
  appName: 'Sound Pad Studio',
  webDir: 'dist',
  bundledWebRuntime: false,
  android: {
    backgroundColor: '#121212',
  },
};

export default config;
