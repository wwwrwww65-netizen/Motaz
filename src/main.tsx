import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './locales/i18n';
import './index.css';
import App from './App.tsx';

// Register PWA Service Worker with safe update handling
registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(<App />);
