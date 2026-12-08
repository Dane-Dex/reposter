import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { initTelegram } from './telegram';
import './styles.css';

const container = document.getElementById('root');
if (container === null) {
  throw new Error('Не найден корневой элемент #root');
}

const telegram = initTelegram();

createRoot(container).render(
  <StrictMode>
    <App telegram={telegram} />
  </StrictMode>,
);
