interface AlphaButlerLogoProps {
  size?: 'sm' | 'lg'
  tone?: 'dark' | 'light'
  showWordmark?: boolean
}

export function AlphaButlerLogo({
  size = 'sm',
  tone = 'dark',
  showWordmark = true,
}: AlphaButlerLogoProps) {
  const isLarge = size === 'lg'

  return (
    <div
      className={`inline-flex items-center ${isLarge ? 'gap-4 sm:gap-5' : 'gap-3'}`}
      aria-label="Alpha_ Butler"
    >
      {/* Chamfered Brass-Bordered Concierge Bell Mark (exact geometry from alpha-butler-logo.html) */}
      <div
        className={`relative flex shrink-0 items-center justify-center border-2 border-[#B8793A] bg-white shadow-sm ${
          isLarge ? 'h-16 w-16 sm:h-20 sm:w-20' : 'h-10 w-10'
        }`}
        style={{
          clipPath: isLarge
            ? 'polygon(14px 0, 100% 0, 100% 100%, 0 100%, 0 14px)'
            : 'polygon(8px 0, 100% 0, 100% 100%, 0 100%, 0 8px)',
        }}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="#B8793A"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={isLarge ? 'h-8 w-8 sm:h-10 sm:w-10' : 'h-5 w-5'}
        >
          <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
      </div>

      {showWordmark ? (
        <span
          className={`font-brand font-semibold tracking-tight whitespace-nowrap ${
            isLarge ? 'text-3xl sm:text-4xl' : 'text-xl sm:text-2xl'
          } ${tone === 'light' ? 'text-[#F4F1EA]' : 'text-[#13151A]'}`}
        >
          <span>Alpha</span>
          <span className="text-[#B8793A]">_</span>
          <span className={isLarge ? 'ml-2' : 'ml-1.5'}>Butler</span>
        </span>
      ) : null}
    </div>
  )
}
