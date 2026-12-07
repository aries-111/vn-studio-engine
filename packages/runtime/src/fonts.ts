import { useEffect } from 'react';
import type { FontAssetDef } from '@vn-engine/schema';

const loadedFontKeys = new Set<string>();

/**
 * Dynamically load imported custom fonts (.ttf / .otf / .woff / .woff2) into `document.fonts`
 * using the standard Web FontFace API so both the UI Editor and VnPlayer render them immediately.
 */
export async function ensureFontsLoaded(fonts: FontAssetDef[] | undefined): Promise<void> {
  if (!fonts || fonts.length === 0 || typeof FontFace === 'undefined') return;

  await Promise.all(
    fonts.map(async (f) => {
      if (!f.asset || !f.family) return;
      const cacheKey = `${f.family}::${f.asset}`;
      if (loadedFontKeys.has(cacheKey)) return;

      try {
        const face = new FontFace(f.family, `url("${f.asset}")`);
        const loaded = await face.load();
        document.fonts.add(loaded);
        loadedFontKeys.add(cacheKey);
      } catch (err) {
        console.error('[VN Studio] Failed to load font:', f.label, err);
      }
    })
  );
}

export function useLoadProjectFonts(fonts: FontAssetDef[] | undefined): void {
  useEffect(() => {
    void ensureFontsLoaded(fonts);
  }, [fonts]);
}
