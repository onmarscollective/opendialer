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
            <path fill={`url(#wave-ribbon-fill-${tile})`} d="M0 650 C240 650 360 720 640 695 S1080 560 1440 650 L1440 694 C1080 604 920 728 640 743 S240 694 0 694Z" />
            <path className="wave-line wave-line--one" d="M0 650 C240 650 360 720 640 695 S1080 560 1440 650" />
            <path className="wave-line wave-line--two" d="M0 662 C240 662 360 732 640 707 S1080 572 1440 662" />
            <path className="wave-line wave-line--one" d="M0 674 C240 674 360 744 640 719 S1080 584 1440 674" />
            <path className="wave-line wave-line--two" d="M0 686 C240 686 360 756 640 731 S1080 596 1440 686" />
          </svg>
        ))}
      </div>
      <div className="wave-background__particles" />
    </div>
  );
}
