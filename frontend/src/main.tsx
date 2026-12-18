import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { errorService } from './services/errorService';
import './styles/tokens.css';
import './styles/global.css';

window.addEventListener('error', (event) => {
  errorService.report('SYSTEM', event.error || event.message, 'window.onerror');
});

window.addEventListener('unhandledrejection', (event) => {
  errorService.report('SYSTEM', event.reason, 'unhandledrejection');
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
