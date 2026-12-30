interface RadialGaugeProps {
  value: number;
  size?: number;
  strokeWidth?: number;
  color?: "gold" | "crimson" | "emerald";
  label?: string;
}

const COLOR_STYLES = {
  gold: {
    stroke: "#e5a93c",
    glow: "drop-shadow(0 0 6px rgba(229, 169, 60, 0.45))",
  },
  crimson: {
    stroke: "#e65367",
    glow: "drop-shadow(0 0 6px rgba(201, 56, 74, 0.45))",
  },
  emerald: {
    stroke: "#34d399",
    glow: "drop-shadow(0 0 6px rgba(52, 211, 153, 0.4))",
  },
};

export function RadialGauge({
  value,
  size = 64,
  strokeWidth = 6,
  color = "gold",
  label,
}: RadialGaugeProps) {
  const clamped = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;
  const style = COLOR_STYLES[color];

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.09)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={style.stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{
            filter: style.glow,
            transition: "stroke-dashoffset 520ms cubic-bezier(0.16, 1, 0.3, 1)",
          }}
        />
      </svg>
      <span className="absolute text-xs font-bold tracking-tight text-zinc-100">
        {label ?? `${Math.round(clamped)}%`}
      </span>
    </div>
  );
}
