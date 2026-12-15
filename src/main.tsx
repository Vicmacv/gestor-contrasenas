import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './estilos.css';
import { iniciarPWA } from './lib/actualizacion';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// El service worker solo existe en la versión compilada.
if (import.meta.env.PROD) iniciarPWA();
