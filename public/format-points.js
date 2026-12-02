const formatter = new Intl.NumberFormat('it-IT', {maximumFractionDigits:2});

export function formatPoints(value) {
  return formatter.format(value);
}
