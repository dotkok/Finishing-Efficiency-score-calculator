/**
 * Entry. Import order matters: setup puts d3 and simple-statistics on window,
 * then the legacy renderers evaluate (d3_config calls d3.format at load).
 */
import './legacy/setup.ts';
import './legacy/d3_config.js';
import './legacy/d3_utilities.js';
import './legacy/d3_charts.js';
import './legacy/hr_diagram.js';

import '@fontsource/syne/400.css';
import '@fontsource/syne/600.css';
import '@fontsource/syne/800.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/600.css';
import './styles.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
