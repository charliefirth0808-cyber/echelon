export const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};
export const csvRows = (rows: unknown[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\n");
export const dollars = (c: number) => (c / 100).toFixed(2);
