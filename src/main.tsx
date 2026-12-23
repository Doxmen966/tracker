import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/instrument-sans';
import './styles.css';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { go } from './router.ts';

createRoot(document.getElementById('root')!).render(<App />);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  void navigator.serviceWorker.register('/sw.js');
  navigator.serviceWorker.addEventListener('message', (e) => e.data === 'open-today' && go('heute'));
}
