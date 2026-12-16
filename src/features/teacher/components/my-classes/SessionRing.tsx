const RADIUS = 30;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** Circle tracker: sessions done out of all sessions in the current cycle(s). */
export default function SessionRing({
  done,
  total,
  color,
}: {
  done: number;
  total: number;
  color: string;
}) {
  const fraction = total > 0 ? Math.min(1, done / total) : 0;

  return (
    <div className="flex shrink-0 flex-col items-center gap-1">
      <div
        className="relative h-[76px] w-[76px]"
        role="img"
        aria-label={total > 0 ? `${done} of ${total} sessions completed` : "No sessions yet"}
      >
        <svg viewBox="0 0 76 76" className="h-full w-full -rotate-90">
          <circle cx="38" cy="38" r={RADIUS} fill="none" strokeWidth="7" stroke={color} opacity="0.16" />
          {fraction > 0 && (
            <circle
              cx="38"
              cy="38"
              r={RADIUS}
              fill="none"
              strokeWidth="7"
              strokeLinecap="round"
              stroke={color}
              strokeDasharray={`${fraction * CIRCUMFERENCE} ${CIRCUMFERENCE}`}
            />
          )}
        </svg>
        <b className="absolute inset-0 flex items-center justify-center text-sm font-semibold text-pd-ink">
          {total > 0 ? `${done}/${total}` : "—"}
        </b>
      </div>
      <small className="text-xs text-pd-ink3">
        {total > 0 ? `${total - done} left` : "No sessions"}
      </small>
    </div>
  );
}
