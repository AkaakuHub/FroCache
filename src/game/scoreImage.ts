import game from '../../unity/Assets/FroCache/Resources/Runner.json';

export async function createScoreImage(cleared: number): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('画像を作成できませんでした。');

  const score = cleared.toLocaleString('ja-JP');
  const scoreFont = '150px "Dela Gothic One", sans-serif';
  await document.fonts.ready;

  const background = context.createLinearGradient(0, 0, 1200, 630);
  background.addColorStop(0, '#272119');
  background.addColorStop(1, '#111312');
  context.fillStyle = background;
  context.fillRect(0, 0, canvas.width, canvas.height);

  context.strokeStyle = '#ffcb462d';
  context.lineWidth = 3;
  for (const x of [-250, 180, 1020, 1450]) {
    context.beginPath();
    context.moveTo(x, 630);
    context.lineTo(600 + (x - 600) * 0.48, 0);
    context.stroke();
  }

  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = '#ffcb46';
  context.font = 'bold 32px system-ui, sans-serif';
  context.fillText('FROCACHE', 600, 104);
  context.fillText('突破', 600, 442);

  context.fillStyle = '#f4f2eb';
  context.font = 'bold 42px system-ui, sans-serif';
  context.fillText(game.title, 600, 172);
  context.font = scoreFont;
  context.fillText(score, 600, 332, 930);
  context.fillRect(432, 515, 336, 2);
  context.font = '26px system-ui, sans-serif';
  context.fillText('frocache.akaaku.net', 600, 555);

  const image = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('画像を作成できませんでした。'));
    }, 'image/png');
  });
  return new File([image], `frocache-${cleared}.png`, { type: image.type });
}
