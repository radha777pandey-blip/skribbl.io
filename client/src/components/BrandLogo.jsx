const LETTERS = [
  { char: 'S', color: '#ef4444' },
  { char: 'K', color: '#f97316' },
  { char: 'R', color: '#eab308' },
  { char: 'I', color: '#22c55e' },
  { char: 'B', color: '#06b6d4' },
  { char: 'B', color: '#3b82f6' },
  { char: 'L', color: '#8b5cf6' },
];

export function BrandLogo({ compact = false }) {
  return (
    <div className={`brand-logo ${compact ? 'brand-logo--compact' : ''}`}>
      <div className="brand-wordmark" aria-label="Skribbl Clone">
        {LETTERS.map((item, idx) => (
          <span
            key={`${item.char}-${idx}`}
            className="brand-letter"
            style={{ backgroundColor: item.color }}
          >
            {item.char}
          </span>
        ))}
        <span className="brand-tag">CLONE</span>
      </div>
      {!compact && (
        <p className="brand-tagline">
          Draw, guess, and laugh together in real-time multiplayer rooms!
        </p>
      )}
    </div>
  );
}
