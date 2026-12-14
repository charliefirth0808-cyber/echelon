// The Echelon "Ascent" mark: three stepped bars, the peak in emerald.
export function LogoMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={(size * 22) / 26} viewBox="0 0 26 22" aria-hidden="true">
      <rect x="0" y="12" width="6" height="10" rx="1.5" fill="#9AA1AB" />
      <rect x="10" y="6" width="6" height="16" rx="1.5" fill="#D5D9DF" />
      <rect x="20" y="0" width="6" height="22" rx="1.5" fill="#10B981" />
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      {!compact && (
        <span className="flex flex-col leading-tight">
          <span className="font-display text-[15px] font-bold tracking-[0.22em]">ECHELON</span>
          <span className="text-[11px] tracking-[0.08em] text-faint">COMMERCE</span>
        </span>
      )}
      <span className="sr-only">Echelon Commerce</span>
    </span>
  );
}
