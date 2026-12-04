import { ArrowLeft, Hexagon, RotateCcw } from 'lucide-react';
import type { Ref } from 'react';
import { RunnerResultShare } from './RunnerResultShare';
import type { Run } from './runner';
import { glyphs } from './runnerArt';

const queueSlots = ['current', 'next', 'third', 'fourth'];
const symbolNames = ['丸', '三角', '四角'];
const lifeSlots = ['first', 'second', 'third'];

export function RunnerHud({
  hud,
  finished,
  resultFrame,
  primary,
  close,
  restart,
}: {
  hud: Pick<Run, 'lives' | 'cleared' | 'queue'>;
  finished: boolean;
  resultFrame?: HTMLCanvasElement | null;
  primary: Ref<HTMLButtonElement>;
  close: () => void;
  restart: () => void;
}) {
  return (
    <>
      {finished && <div className="runner-result-backdrop" aria-hidden="true" />}
      <header className="runner-header">
        <div>
          <button type="button" className="runner-back" aria-label="ホームに戻る" onClick={close}>
            <ArrowLeft size={21} aria-hidden="true" />
          </button>
        </div>
        {!finished && (
          <div className="runner-lives" aria-label={`ライフ${hud.lives}`} role="img">
            {lifeSlots.map((slot, index) => (
              <Hexagon key={slot} data-full={index < hud.lives} aria-hidden="true" />
            ))}
          </div>
        )}
      </header>
      <div className="runner-progress">
        <output aria-label="スコア">{hud.cleared.toLocaleString('ja-JP')}</output>
        {finished ? (
          <div className="runner-actions">
            <button type="button" className="runner-main" ref={primary} onClick={restart}>
              <RotateCcw size={16} aria-hidden="true" /> もう一度
            </button>
            <RunnerResultShare key={hud.cleared} cleared={hud.cleared} frame={resultFrame} />
          </div>
        ) : (
          <div
            className="runner-sequence"
            role="img"
            aria-label={`通る順番 ${hud.queue.map((symbol) => symbolNames[symbol]).join('、')}`}
          >
            {queueSlots.map((slot, index) => (
              <span key={slot} data-next={index === 0}>
                <img src={glyphs[hud.queue[index]]} alt="" draggable={false} />
              </span>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
