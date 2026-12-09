/** Compare validated decimal strings/numbers without rounding the strings to doubles. */
export function compareDecimal(
  left: number | string,
  right: number | string,
): number {
  function parts(value: number | string) {
    const [mantissa = "0", exponent = "0"] = String(value).split(/[eE]/);
    const [whole = "0", fraction = ""] = mantissa.split(".");
    return {
      coefficient: BigInt(`${whole}${fraction}`),
      exponent: Number(exponent) - fraction.length,
    };
  }
  const a = parts(left),
    b = parts(right);
  const base = Math.min(a.exponent, b.exponent);
  const scaledA = a.coefficient * 10n ** BigInt(a.exponent - base);
  const scaledB = b.coefficient * 10n ** BigInt(b.exponent - base);
  return scaledA < scaledB ? -1 : scaledA > scaledB ? 1 : 0;
}
