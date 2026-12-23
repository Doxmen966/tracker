import { MOODS } from '../../shared/values.ts';

/** Von kühlem Nachtblau über Grau zu warmem Lampenlicht */
export const MOOD_COLORS = ['#6f7ff0', '#7580b8', '#868691', '#c29a62', '#f2b65c'];
export const moodColor = (m: number) => MOOD_COLORS[Math.max(0, Math.min(4, Math.round(m) - 1))];

const MOUTHS = ['M14 28 Q20 21 26 28', 'M14.5 27 Q20 24 25.5 27', 'M14.5 26 L25.5 26', 'M14 24.5 Q20 30 26 24.5', 'M12.5 23 Q20 34 27.5 23 Z'];

export function MoodFace({ mood, size = 40, dim }: { mood: number; size?: number; dim?: boolean }) {
  const i = Math.max(0, Math.min(4, Math.round(mood) - 1));
  const ink = dim ? MOOD_COLORS[i] : '#12141d';
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="18.5" fill={dim ? 'transparent' : MOOD_COLORS[i]} stroke={MOOD_COLORS[i]} strokeWidth="1.5" />
      {i === 0 ? (
        <path d="M12 15.5 L16.5 17.5 M28 15.5 L23.5 17.5" stroke={ink} strokeWidth="2.2" strokeLinecap="round" />
      ) : (
        <>
          <circle cx="14.5" cy="17" r="1.9" fill={ink} />
          <circle cx="25.5" cy="17" r="1.9" fill={ink} />
        </>
      )}
      <path d={MOUTHS[i]} stroke={ink} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill={i === 4 ? ink : 'none'} />
    </svg>
  );
}

export function MoodPicker({ value, onChange }: { value: number | null; onChange: (m: number | null) => void }) {
  return (
    <div className="mood-picker" role="radiogroup" aria-label="Stimmung">
      {MOODS.map((label, i) => {
        const m = i + 1;
        const on = value === m;
        return (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={on}
            className={`mood ${on ? 'on' : ''}`}
            onClick={() => onChange(on ? null : m)}
          >
            <MoodFace mood={m} size={52} dim={!on} />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
