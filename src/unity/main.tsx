import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { startDiagnostics } from '../diagnostics/log';
import { StartupProgress } from '../home/AvatarProgress';
import '../styles.css';

startDiagnostics('Unity WebGL');

const UnityHome = lazy(() => import('./UnityHome'));

const root = document.getElementById('root');
if (!root) throw new Error('Application root is missing');
createRoot(root).render(
  <Suspense fallback={<StartupProgress />}>
    <UnityHome />
  </Suspense>,
);
