/**
 * Entry. The chart renderers are NOT imported here: they load the first time a
 * page draws a chart (src/charts.ts), so the board's first view skips d3.
 */
import './styles.css';
import './outfield.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { pointByHolding } from './spatial/core/hold.ts';

pointByHolding();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
