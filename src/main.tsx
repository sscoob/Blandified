import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';

document.documentElement.classList.toggle('ios-standalone', 'standalone' in navigator && navigator.standalone === true);

if ('serviceWorker' in navigator) {
  const serviceWorker = navigator.serviceWorker;
  let hadController = Boolean(serviceWorker.controller);
  let checking = false;

  async function checkForUpdate() {
    if (document.visibilityState !== 'visible' || checking) return;
    checking = true;
    try {
      const registration = await serviceWorker.getRegistration();
      await registration?.update();
    } catch {
      // The PWA can resume offline. Retry on the next foreground event.
    } finally {
      checking = false;
    }
  }

  function reloadOnUpdate() {
    if (!serviceWorker.controller) return;
    if (hadController) {
      serviceWorker.removeEventListener('controllerchange', reloadOnUpdate);
      window.location.reload();
    }
    hadController = true;
  }

  document.addEventListener('visibilitychange', checkForUpdate);
  window.addEventListener('focus', checkForUpdate);
  serviceWorker.addEventListener('controllerchange', reloadOnUpdate);
}

const container = document.getElementById('root');
if (!container) {
  throw new Error('Root mount element #root not found');
}

createRoot(container).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
