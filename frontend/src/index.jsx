import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import { BrowserRouter, HashRouter } from 'react-router-dom';

// Static previews use hash routes; refreshing a workspace never needs a server rewrite.
const Router=import.meta.env.VITE_PREVIEW_MODE==='true'?HashRouter:BrowserRouter;
const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <Router>
      <App />
    </Router>
  </React.StrictMode>
);
