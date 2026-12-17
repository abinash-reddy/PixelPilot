import Link from "next/link";

/** The mark: a viewfinder corner (the frame) and one lit pixel (the heading). */
export function LogoMark({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden>
      <path d="M4 20V4h16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" />
      <rect x="11" y="11" width="9" height="9" fill="var(--color-flare)" />
    </svg>
  );
}

export function Logo({ href = "/", compact }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="group inline-flex items-center gap-2.5 text-fg" aria-label="PixelPilot AI home">
      <LogoMark className="transition-transform duration-300 ease-out group-hover:-translate-y-0.5" />
      {!compact && (
        <span className="text-[15px] font-semibold tracking-[-0.01em]">
          PixelPilot<span className="ml-1.5 font-mono text-[10px] font-medium tracking-[0.14em] text-faint">AI</span>
        </span>
      )}
    </Link>
  );
}
