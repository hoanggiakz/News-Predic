// ISO 8601 durations as YouTube writes them (PT1H2M3S, P1DT2H, P0D for some live streams).
// Years and months have no fixed length in seconds, so they are deliberately not accepted.
// The lookahead after T requires at least one time part, so "PT" alone is rejected.
const DURATION_PATTERN = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?=\d)(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/u;

// Seconds per unit, in the order of the capture groups above.
const UNIT_SECONDS = [604_800, 86_400, 3_600, 60, 1] as const;

/** Converts an ISO 8601 duration to whole seconds; anything it cannot read exactly returns null. */
export function parseIsoDuration(value: string): number | null {
  const match = DURATION_PATTERN.exec(value);
  // "P" alone matches with every part empty, but it carries no duration.
  if (match === null || value === 'P') return null;

  return UNIT_SECONDS.reduce((total, unit, index) => {
    const part = match[index + 1];
    return part === undefined ? total : total + Number(part) * unit;
  }, 0);
}
