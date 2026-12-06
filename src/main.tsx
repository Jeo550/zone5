import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/anton/400.css';
import '@fontsource/inter/200.css';
import '@fontsource/inter/300.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/space-grotesk/500.css';
import '@fontsource/space-grotesk/700.css';
import '@fontsource/archivo/800.css';
import '@fontsource/archivo/900-italic.css';
import '@fontsource/noto-sans-kr/400.css';
import '@fontsource/noto-sans-kr/700.css';
import '@fontsource/noto-sans-kr/900.css';
import './styles.css';
import './Install';
import { App } from './App';
import { Capacitor } from '@capacitor/core';

// 웹(PWA)에서만 서비스워커를 켠다. 플레이 스토어 앱(Capacitor)은 파일을 앱 안에 들고 있어서 필요 없다.
if (!Capacitor.isNativePlatform()) import('virtual:pwa-register').then((m) => m.registerSW({ immediate: true })).catch(() => { /* ignore */ });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
