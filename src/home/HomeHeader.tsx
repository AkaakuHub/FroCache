import { OpfsStatus } from './OpfsStatus';

const renderers = {
  ual: { href: '/', name: 'Three.js＋UAL' },
  unity: { href: '/unity/', name: 'Unity WebGL' },
  conversion: { href: '/unity-assets/', name: 'Unity変換' },
} as const;

export type HomeEngine = keyof typeof renderers;

export function HomeHeader({ engine }: { engine: HomeEngine }) {
  return (
    <header className="home-header">
      <div className="home-mark">
        <span className="home-symbol" aria-hidden="true" />
        <h1>
          FRO<span>CACHE</span>
        </h1>
      </div>
      <nav className="home-links" aria-label="比較版へ移動">
        {Object.entries(renderers).map(([id, { href, name }]) =>
          id === engine ? null : (
            <a key={id} className="renderer-link" href={href}>
              {name}
            </a>
          ),
        )}
      </nav>
      <OpfsStatus />
    </header>
  );
}
