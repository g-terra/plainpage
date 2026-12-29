// The words on the small button that stands for references. Pure function, tested in Node.
// It shows the marker as printed. Only a long one is cut: "(Smith & Jones, 2020; Lee, 2019)" becomes "Smith & Jones, 2020 +1".
export function citeLabel(text, many) {
  const t = text.trim().replace(/\s+/g, ' '); if (t.length <= 14) return t;
  const parts = t.replace(/^[([]|[)\]]$/g, '').split(/\s*;\s*/), first = parts[0].length > 28 ? parts[0].slice(0, 26).trimEnd() + '…' : parts[0], more = Math.max(parts.length, many) - 1;
  return parts.length > 1 ? `${first} +${more}` : first;
}
