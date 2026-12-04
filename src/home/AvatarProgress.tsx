import './avatar-progress.css';

const dots = Array.from({ length: 28 }, (_, index) => index * (360 / 28));

export type LoadProgress = { label: string; value?: number };

export function AvatarProgress({ value, label }: LoadProgress) {
  const percent = value === undefined ? undefined : Math.max(0, Math.min(100, Math.floor(value)));
  return (
    <div className="avatar-progress" role="progressbar" aria-label={label} aria-valuenow={percent}>
      <div className="avatar-progress-ring" aria-hidden="true">
        {dots.map((angle, index) => (
          <i
            key={angle}
            data-filled={percent !== undefined && (percent * dots.length) / 100 > index}
            style={{ rotate: `${angle}deg` }}
          />
        ))}
      </div>
      <div className="avatar-progress-content" aria-hidden="true">
        {percent !== undefined && (
          <strong>
            {percent}
            <small>%</small>
          </strong>
        )}
      </div>
      <span className="avatar-progress-label" aria-hidden="true">
        {label}
      </span>
    </div>
  );
}

export function StartupProgress() {
  return (
    <div className="avatar-progress-boot">
      <AvatarProgress label="準備中" />
    </div>
  );
}
