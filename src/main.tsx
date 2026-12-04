import { createRoot } from 'react-dom/client';
import { startDiagnostics } from './diagnostics/log';
import { checkEnvironment } from './environment/check';
import { HomeHeader } from './home/HomeHeader';
import { StageField } from './home/StageField';
import ThreeHome from './home/ThreeHome';
import './styles.css';

const engine = /^\/unity-assets\/?$/u.test(location.pathname) ? 'conversion' : 'ual';
startDiagnostics(engine === 'conversion' ? 'Unity変換' : 'Three.js + UAL');
const environmentIssue = engine === 'ual' ? checkEnvironment() : null;

function App() {
  if (environmentIssue === null) return <ThreeHome engine={engine} />;
  return (
    <main className="home-world">
      <StageField />
      <HomeHeader engine={engine} />
      <p className="home-unavailable" role="alert">
        {environmentIssue}
      </p>
    </main>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('Application root is missing');
createRoot(root).render(<App />);
