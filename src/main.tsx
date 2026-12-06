import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/outfit';
import '@fontsource-variable/plus-jakarta-sans';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/screens.css';
import './i18n';
import { App } from './App';
import { AppProvider } from './state/AppContext';
import { createRepository } from './data';
import { startPwa } from './pwa';

const repo = await createRepository();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider repo={repo}>
      <App />
    </AppProvider>
  </StrictMode>,
);

startPwa();
