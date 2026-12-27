import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { registerServiceWorker } from './services/pwa';
import { AppDataProvider } from './shared/context/AppDataContext';

function RootApp() {
  const [applyUpdateFn, setApplyUpdateFn] = useState<(() => void) | null>(null);

  useEffect(() => {
    if (!import.meta.env.PROD) return;
    return registerServiceWorker({
      onUpdateAvailable: (apply) => {
        setApplyUpdateFn(() => apply);
      },
    });
  }, []);

  return (
    <AppDataProvider>
      <App
        updateAvailable={applyUpdateFn !== null}
        onApplyUpdate={applyUpdateFn ?? undefined}
      />
    </AppDataProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootApp />
  </StrictMode>
);
