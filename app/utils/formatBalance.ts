/**
 * Splits a formatted KRISTA decimal string (e.g. "14820.50000000") into
 * a thousands-grouped whole integer string and its fractional part with dot.
 */
export function splitKristaBalance(kristaStr: string): { whole: string; fraction: string } {
  const cleaned = (kristaStr ?? '').trim().replaceAll(',', '');
  if (!cleaned) {
    return { whole: '0', fraction: '.00000000' };
  }

  let sign = '';
  let body = cleaned;
  if (body.startsWith('-') || body.startsWith('+')) {
    sign = body[0] === '-' ? '-' : '';
    body = body.slice(1);
  }

  const dotIdx = body.indexOf('.');
  const rawInt = (dotIdx >= 0 ? body.slice(0, dotIdx) : body) || '0';
  const rawFrac = dotIdx >= 0 ? body.slice(dotIdx + 1) : '';

  const normalizedInt = rawInt.replace(/^0+(?=\d)/, '');
  const groupedInt = normalizedInt.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  return {
    whole: `${sign}${groupedInt}`,
    fraction: rawFrac.length > 0 ? `.${rawFrac}` : ''
  };
}
