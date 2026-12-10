// How the docs pictures are taken (`pnpm docs:images`): the viewports, the hidden toasts and the seeded random source.
// Shared by docs-images.spec.ts (the docs' English pictures) and tool-page-pictures.spec.ts (the tool pages' other
// languages), so the pictures of one screen are taken the same way in every language.

/** The viewports of the pictures, at 2x. */
export const VIEWPORTS = { phone: { width: 390, height: 844 }, desktop: { width: 1280, height: 800 } } as const;

/** Toasts ("Ready to work offline", "Copied") come and go — they don't belong in a docs image. */
export const HIDE_TOASTS = "[data-toasts] { display: none; }";

/** The seed of {@link seedRandom} for every docs picture. */
export const RANDOM_SEED = 20261108;

/**
 * Runs in the page before any app script: replaces crypto.getRandomValues with a seeded PRNG
 * (mulberry32), so every shuffle/random pick is the same in every run and in both themes.
 * Docs images only — the app itself always uses the device's secure random numbers.
 */
export function seedRandom(seed: number): void {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
  Object.defineProperty(crypto, "getRandomValues", {
    configurable: true,
    value: <T extends ArrayBufferView | null>(array: T): T => {
      if (array) {
        const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
        for (let i = 0; i < bytes.length; i += 4) {
          const n = next();
          for (let k = 0; k < 4 && i + k < bytes.length; k++) bytes[i + k] = (n >>> (8 * k)) & 0xff;
        }
      }
      return array;
    },
  });
  Math.random = (): number => next() / 2 ** 32;
}
