/**
 * A rough token count for a tool definition: four characters a token, the
 * usual rule of thumb for English and JSON. Each model counts differently, so
 * it is shown as an approximation and rounded to two significant figures.
 */
export function approximateTokens(chars: number): number {
  const tokens = chars / 4;
  if (tokens < 100) return Math.round(tokens);
  return Number(tokens.toPrecision(2));
}
