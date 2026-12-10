import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './styles.css';

const tema = localStorage.getItem('tema');
if (tema === 'claro') document.documentElement.dataset.theme = 'light';
if (tema === 'escuro') document.documentElement.dataset.theme = 'dark';

registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
