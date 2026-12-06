import type { CapacitorConfig } from '@capacitor/cli';

// 플레이 스토어 앱(안드로이드). 웹 파일(dist)을 앱 안에 넣어서 인터넷 없이도 열림.
// 헬스 커넥트(삼성 헬스·가민 심박) 연동 때문에 TWA 대신 Capacitor로 감쌈 (2026-12-06).
const config: CapacitorConfig = {
  appId: 'com.zone5.app',
  appName: 'ZONE5',
  webDir: 'dist',
  backgroundColor: '#000000',
  android: { allowMixedContent: false },
  plugins: {
    SocialLogin: { providers: { google: true, facebook: false, apple: false, twitter: false } }
  }
};

export default config;
