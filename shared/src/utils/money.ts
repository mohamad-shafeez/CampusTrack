const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

const inrWholeFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0
});

export function formatInr(value: number): string {
  if (!Number.isFinite(value)) {
    return inrFormatter.format(0);
  }
  return inrFormatter.format(value);
}

export function formatInrWhole(value: number): string {
  if (!Number.isFinite(value)) {
    return inrWholeFormatter.format(0);
  }
  return inrWholeFormatter.format(Math.round(value));
}
