import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';

document.documentElement.toggleAttribute('data-ios-home', 'standalone' in navigator && navigator.standalone === true);

if ('serviceWorker' in navigator) {
  const serviceWorker = navigator.serviceWorker;
  let hadController = Boolean(serviceWorker.controller);
  let checking = false;
  let updateReady = false;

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

  function reloadAtHome() {
    if (!updateReady || document.visibilityState !== 'visible' || document.querySelector('[role="dialog"]')) return;
    if (!['', '#', '#/', '#/atlas'].includes(window.location.hash)) return;
    updateReady = false;
    window.location.reload();
  }

  function reloadOnUpdate() {
    if (!serviceWorker.controller) return;
    if (hadController) {
      updateReady = true;
      reloadAtHome();
    }
    hadController = true;
  }

  document.addEventListener('visibilitychange', checkForUpdate);
  window.addEventListener('focus', checkForUpdate);
  window.addEventListener('hashchange', reloadAtHome);
  document.addEventListener('visibilitychange', reloadAtHome);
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
