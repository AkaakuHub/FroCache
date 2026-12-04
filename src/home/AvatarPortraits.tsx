import { type AvatarId, avatarIds, demoAssets } from '../assets/catalog';

const portraits = import.meta.glob<string>(
  '../../unity/Assets/FroCache/Resources/Portraits/*.png',
  { eager: true, import: 'default', query: '?url' },
);

export function AvatarPortraits({
  avatar,
  busy,
  choose,
}: {
  avatar: AvatarId;
  busy: boolean;
  choose: (id: AvatarId) => void;
}) {
  return (
    <fieldset className="avatar-portraits" aria-label="アバターを選ぶ">
      {avatarIds.map((id) => {
        const label = `${demoAssets[id].name} ${id.endsWith('summer') ? '夏服' : '冬服'}`;
        return (
          <button
            type="button"
            key={id}
            disabled={busy}
            aria-label={label}
            title={label}
            aria-pressed={avatar === id}
            onClick={() => choose(id)}
          >
            <img
              src={portraits[`../../unity/Assets/FroCache/Resources/Portraits/${id}.png`]}
              alt=""
              decoding="async"
            />
          </button>
        );
      })}
    </fieldset>
  );
}
