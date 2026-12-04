import { Database } from 'lucide-react';
import { useEffect, useState } from 'react';

type Availability = { available: true } | { available: false; detail?: string };

export function OpfsStatus() {
  const [state, setState] = useState<Availability>();
  useEffect(() => {
    if (typeof Worker !== 'function' || typeof navigator.storage?.getDirectory !== 'function') {
      setState({ available: false });
      return;
    }

    let probe: Worker;
    try {
      probe = new Worker(new URL('../environment/opfsProbe.worker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      setState({ available: false });
      return;
    }
    function finish(result: Availability) {
      setState(result);
      probe.terminate();
    }
    probe.onmessage = ({ data }: MessageEvent<Availability>) => finish(data);
    probe.onerror = () => finish({ available: false });
    return () => probe.terminate();
  }, []);

  return (
    <span
      className="opfs-indicator"
      data-available={state?.available}
      title={state?.available === false ? state.detail : undefined}
      role="status"
    >
      <Database size={14} aria-hidden="true" />
      OPFS {state === undefined ? '確認中' : state.available ? '利用可' : '利用不可'}
    </span>
  );
}
