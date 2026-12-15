const priceFormatter = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function decimalToCents(value: string | number): number {
  const text = String(value).trim();
  const match = /^([0-9]+)(?:\.([0-9]{1,2}))?$/.exec(text);

  if (!match) {
    return 0;
  }

  const pesos = Number(match[1]);
  const decimales = (match[2] ?? "").padEnd(2, "0");
  return pesos * 100 + Number(decimales);
}

export function formatCents(cents: number): string {
  return priceFormatter.format(cents / 100);
}
