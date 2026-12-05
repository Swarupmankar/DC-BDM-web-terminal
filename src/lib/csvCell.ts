// Spreadsheet-safe CSV cell: text that could start a formula gets a leading apostrophe,
// but a plain number (including a negative P&L) stays a number (WT-12).
export function csvCell(value: unknown) {
  let text = String(value ?? "");
  if (!/^-?\d+(\.\d+)?$/.test(text) && /^[=+@\-\t\r]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
