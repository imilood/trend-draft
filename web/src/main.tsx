import { createRoot } from 'react-dom/client';
import './styles.css';
import { init } from './tg';
import { App } from './App';
init();
createRoot(document.getElementById('root')!).render(<App />);
