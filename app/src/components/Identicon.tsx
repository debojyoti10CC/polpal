/**
 * Dot identicon: a 5×5 grid of round dots, mirrored left-to-right, inside a
 * dark circle with a tinted ring. Each dot takes one of a few shades from a
 * two-hue palette, all derived from the seed (a wallet address, a loan, the
 * agent), so the same seed always gives the same badge.
 */
function rng(seed: string) {
  // FNV-1a seed, then xorshift32 for a stream of numbers.
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  let x = h || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    return x / 0x100000000;
  };
}

export function Identicon({ seed, size = 24, title }: { seed: string; size?: number; title?: string }) {
  const r = rng(seed);
  const hue = Math.floor(r() * 360);
  const hue2 = (hue + 25 + Math.floor(r() * 70)) % 360;
  const palette = [
    `hsl(${hue} 85% 66%)`,
    `hsl(${hue} 70% 52%)`,
    `hsl(${hue2} 85% 68%)`,
    `hsl(${hue2} 75% 56%)`,
  ];

  // Left half + middle column; mirror to the right. Keep the badge from being empty.
  const dots: { x: number; y: number; c: string }[] = [];
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 3; x++) {
      if (r() < 0.55) {
        const c = palette[Math.floor(r() * palette.length)];
        dots.push({ x, y, c });
        if (x < 2) dots.push({ x: 4 - x, y, c });
      }
    }
  }
  if (dots.length < 6) dots.push({ x: 2, y: 1, c: palette[0] }, { x: 2, y: 2, c: palette[2] }, { x: 2, y: 3, c: palette[1] });

  const step = 5.2;
  const origin = 20 - step * 2;
  return (
    <svg
      className="identicon"
      width={size}
      height={size}
      viewBox="0 0 40 40"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <circle cx={20} cy={20} r={19.25} fill={`hsl(${hue} 22% 11%)`} stroke={`hsl(${hue} 25% 30%)`} strokeWidth={1.5} />
      {dots.map((d, i) => (
        <circle key={i} cx={origin + d.x * step} cy={origin + d.y * step} r={1.9} fill={d.c} />
      ))}
    </svg>
  );
}
