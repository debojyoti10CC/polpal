/**
 * GitHub-style identicon: a 5×5 pixel grid mirrored left-to-right, one colour,
 * derived deterministically from a seed (a wallet address, a loan, the agent).
 */
function hash(seed: string) {
  // FNV-1a, then xorshift to get more bits.
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  const bits: number[] = [];
  let x = h || 1;
  for (let i = 0; i < 4; i++) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    bits.push(x);
  }
  return { h, bits };
}

export function Identicon({ seed, size = 24, title }: { seed: string; size?: number; title?: string }) {
  const { h, bits } = hash(seed);
  const hue = h % 360;
  const fg = `hsl(${hue} 65% 62%)`;
  const bg = `hsl(${hue} 30% 14%)`;
  const cells: [number, number][] = [];
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 3; x++) {
      const bit = (bits[(y * 3 + x) % 4] >>> (y * 3 + x)) & 1;
      if (bit) {
        cells.push([x, y]);
        if (x < 2) cells.push([4 - x, y]);
      }
    }
  }
  return (
    <svg
      className="identicon"
      width={size}
      height={size}
      viewBox="-0.5 -0.5 6 6"
      shapeRendering="crispEdges"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <rect x={-0.5} y={-0.5} width={6} height={6} fill={bg} />
      {cells.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={fg} />
      ))}
    </svg>
  );
}
