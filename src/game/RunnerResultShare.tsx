import { Download, Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createScoreImage } from './scoreImage';

export function RunnerResultShare({ cleared }: { cleared: number }) {
  const [image, setImage] = useState<{ file: File; url: string }>();
  const [error, setError] = useState('');
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    let active = true;
    let url: string | undefined;
    void createScoreImage(cleared)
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
  }, [cleared]);

  const data = image && { files: [image.file], title: 'FroCache' };
  if (image && (error || typeof navigator.share !== 'function' || !navigator.canShare?.(data))) {
    return (
      <>
        <a href={image.url} download={image.file.name}>
          <Download size={17} aria-hidden="true" /> 画像を保存
        </a>
        {error && <p role="status">{error}</p>}
      </>
    );
  }

  return (
    <>
      <button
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
      {error && <p role="status">{error}</p>}
    </>
  );
}
