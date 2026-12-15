// Decorative only: CSS moves a few composited layers rather than running a canvas loop.
export function WaveBackground() {
  return (
    <div className="wave-background" aria-hidden="true">
      <div className="wave-background__ribbons">
        {[0, 1].map((tile) => (
          <svg key={tile} viewBox="0 0 1440 900" preserveAspectRatio="none" focusable="false">
            <defs>
              <linearGradient id={`wave-ribbon-fill-${tile}`} x1="0" x2="0" y1="0" y2="1">
                <stop stopColor="#d3fff1" stopOpacity=".22" />
                <stop offset="1" stopColor="#a4e0c8" stopOpacity=".01" />
              </linearGradient>
            </defs>
            <path fill={`url(#wave-ribbon-fill-${tile})`} d="M0 662 C240 662 400 710 720 680 S1200 662 1440 662 L1440 680 C1200 680 1020 680 720 696 S240 680 0 680Z" />
            <path className="wave-line wave-line--one" d="M0 664 C240 664 400 706 720 678 S1200 664 1440 664" />
            <path className="wave-line wave-line--two" d="M0 670 C240 670 400 713 720 686 S1200 670 1440 670" />
            <path className="wave-line wave-line--one" d="M0 676 C240 676 400 720 720 693 S1200 676 1440 676" />
            <path className="wave-line wave-line--two" d="M0 682 C240 682 400 726 720 700 S1200 682 1440 682" />
          </svg>
        ))}
      </div>
      <div className="wave-background__particles" />
    </div>
  );
}
