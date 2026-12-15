export function FlorCerezo({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      {[0, 72, 144, 216, 288].map((deg) => (
        <ellipse
          key={deg}
          cx="20"
          cy="20"
          rx="7"
          ry="4"
          fill="#F2C4CE"
          opacity="0.85"
          transform={`rotate(${deg} 20 20) translate(0 -10)`}
        />
      ))}
      <circle cx="20" cy="20" r="3" fill="#E8D09A" />
    </svg>
  );
}

export function DivisorOrnamento() {
  return (
    <div className="my-2 flex items-center gap-3" aria-hidden="true">
      <div
        className="h-px flex-1"
        style={{ background: "linear-gradient(90deg, transparent, #C9A84C)" }}
      />
      <FlorCerezo className="size-6 shrink-0" />
      <div
        className="h-px flex-1"
        style={{ background: "linear-gradient(90deg, #C9A84C, transparent)" }}
      />
    </div>
  );
}
