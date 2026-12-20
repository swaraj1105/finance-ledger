export function neutralizeSpreadsheetFormula(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export function serializeCsvField(value: string, textField = false): string {
  const safeValue = textField ? neutralizeSpreadsheetFormula(value) : value;
  return `"${safeValue.replace(/"/g, '""')}"`;
}

export function serializeCsvRow(
  values: readonly string[],
  textFieldIndexes: ReadonlySet<number> = new Set(),
): string {
  return values
    .map((value, index) => serializeCsvField(value, textFieldIndexes.has(index)))
    .join(",");
}
