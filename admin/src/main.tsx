import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import './styles/globals.css';
import './app/i18n';

import { App } from './app/app';
import { modules } from './app/modules';
import { validateModules } from './app/registry';
import { setUnauthorizedHandler } from './core/api/client';
import { routes } from './core/config/routes';
import { initTheme } from './core/theme/engine';

initTheme();

if (import.meta.env.DEV) {
  for (const problem of validateModules(modules)) console.warn(`[modules] ${problem}`);
}

// Session expired mid-use: send the user to sign in, then back to where they were.
setUnauthorizedHandler(() => {
  const { pathname, search } = window.location;
  if (pathname.startsWith(routes.app.path)) {
    window.location.assign(routes.login.href({ redirectTo: pathname + search }));
  }
});

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root not found');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
