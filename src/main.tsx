import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { db } from '@/db/database';
import { seedSampleProductsOnceOnStartup } from '@/db/sampleCatalog';
import '@/i18n';
import '@/index.css';
import { App } from './App';

registerSW({ immediate: true });
void seedSampleProductsOnceOnStartup(db);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
