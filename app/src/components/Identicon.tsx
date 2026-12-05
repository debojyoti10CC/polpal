/**
 * Pixel-art avatar (DiceBear "pixel-art" style), generated in the browser from
 * a seed: a wallet address, a loan or the agent. Same seed, same face.
 * Nothing is sent to DiceBear's servers.
 */
import { createAvatar } from "@dicebear/core";
import { pixelArt } from "@dicebear/collection";

const BG = ["1b1f3b", "1f2a24", "2a1f2b", "2b261c", "1c2633", "2a1d1d"];
const cache = new Map<string, string>();

function avatarUri(seed: string) {
  let uri = cache.get(seed);
  if (!uri) {
    uri = createAvatar(pixelArt, { seed, backgroundColor: BG }).toDataUri();
    if (cache.size > 500) cache.clear();
    cache.set(seed, uri);
  }
  return uri;
}

export function Identicon({ seed, size = 24, title }: { seed: string; size?: number; title?: string }) {
  return (
    <img
      className="identicon"
      src={avatarUri(seed)}
      width={size}
      height={size}
      alt={title ?? ""}
      aria-hidden={title ? undefined : true}
      draggable={false}
    />
  );
}
