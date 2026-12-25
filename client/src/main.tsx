import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { LanguageProvider } from './i18n/LanguageContext';
import { FirebaseProvider } from './components/firebase/FirebaseProvider';
import { MapsProvider } from './components/maps/HospitalCampusMap';
import App from './App';
import './index.css';

// Tier 1 Google Maps quota defense (before React render)
(window as any).gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};
const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  origConsoleError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
};

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <FirebaseProvider>
          <MapsProvider>
            <App />
            <Toaster richColors position="top-right" />
          </MapsProvider>
        </FirebaseProvider>
      </LanguageProvider>
    </QueryClientProvider>
  </React.StrictMode>,
);
