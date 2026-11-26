export interface Quality {
  tier: 'high' | 'low';
  maxPixelRatio: number;
  antialias: boolean;
  /** Multiplier for the number of props in each decor. */
  density: number;
}

/**
 * Rough device tier from cheap hints. The renderer also lowers the pixel ratio at runtime when
 * frames get slow (see Experience), so a wrong guess here is corrected quickly.
 */
export function detectQuality(): Quality {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const coarse = matchMedia('(pointer: coarse)').matches;
  const weak = (navigator.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4 || coarse;
  const forced = new URLSearchParams(location.search).get('quality');
  const low = forced ? forced === 'low' : weak;
  return low
    ? { tier: 'low', maxPixelRatio: 1.5, antialias: false, density: 0.5 }
    : { tier: 'high', maxPixelRatio: 2, antialias: true, density: 1 };
}
