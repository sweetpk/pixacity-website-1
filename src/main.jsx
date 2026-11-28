/**
 * ============================================================================
 * FILE: src/main.jsx
 * ROLE: Application JavaScript Entry Point
 * ============================================================================
 * Loads global styles (`src/styles/index.css`) and mounts the React `<App />`
 * component into `#root` inside `src/index.html`.
 * ============================================================================
 */

import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './styles/index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
