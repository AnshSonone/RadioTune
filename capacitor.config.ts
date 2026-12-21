import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.radiotune.app',
  appName: 'RadioTune',
  webDir: 'public',
  server: {
    url: 'https://main.d34gq3r75rvzov.amplifyapp.com/', // your deployed HTTPS URL
    androidScheme: 'https',
    cleartext: false,
  },
};

export default config;