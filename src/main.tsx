import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles/index.css';
import { setupAutoUpdate } from './pwa';
import { initGroups } from './group/store';

setupAutoUpdate();
initGroups();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
