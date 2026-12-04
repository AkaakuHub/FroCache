import { Download, Share2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import game from '../../unity/Assets/FroCache/Resources/Runner.json';
import { createScoreImage } from './scoreImage';

const gameUrl = 'https://frocache.akaaku.net/';

export function RunnerResultShare({
  cleared,
  frame,
}: {
  cleared: number;
  frame?: HTMLCanvasElement | null;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const [image, setImage] = useState<{ file: File; url: string }>();
  const [error, setError] = useState('');
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    const result = button.current?.closest<HTMLElement>('.runner-game');
    if (!frame || !result) return;
    let active = true;
    let url: string | undefined;
    void createScoreImage(frame, result, cleared)
      .then((file) => {
        if (!active) return;
        url = URL.createObjectURL(file);
        setImage({ file, url });
      })
      .catch(() => {
        if (active) setError('スコア画像を作成できませんでした。');
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [cleared, frame]);

  const post = `FroCache「${game.title}」で${cleared.toLocaleString('ja-JP')}回突破！ #FroCache`;
  const data = image && { files: [image.file], text: `${post}\n${gameUrl}` };
  if (
    frame === null ||
    error ||
    (image && (typeof navigator.share !== 'function' || !navigator.canShare?.(data)))
  ) {
    const intent = new URL('https://twitter.com/intent/tweet');
    intent.search = new URLSearchParams({ text: post, url: gameUrl }).toString();
    return (
      <>
        {image && (
          <a href={image.url} download={image.file.name}>
            <Download size={17} aria-hidden="true" /> 画像を保存
          </a>
        )}
        <a href={intent.href} target="_blank" rel="noopener noreferrer">
          <Share2 size={17} aria-hidden="true" /> Xで共有
        </a>
        {(error || frame === null) && (
          <p role="status">{error || '結果画面を撮影できませんでした。'}</p>
        )}
      </>
    );
  }

  return (
    <button
      ref={button}
      className="runner-share-button"
      type="button"
      disabled={!data || sharing}
      onClick={async () => {
        if (!data) return;
        setSharing(true);
        try {
          await navigator.share(data);
        } catch (cause) {
          if (!(cause instanceof DOMException && cause.name === 'AbortError'))
            setError('スコア画像を共有できませんでした。');
        } finally {
          setSharing(false);
        }
      }}
    >
      <Share2 size={17} aria-hidden="true" /> 画像を共有
    </button>
  );
}
