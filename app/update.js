// Is version a newer than version b? Only plain versions such as v0.2.0 count.
export function newer(a, b) {
  const read = v => /^v?\d+\.\d+\.\d+(-\w+)?$/.test(v || '') ? v.replace(/^v|-.*$/g, '').split('.').map(Number) : null, x = read(a), y = read(b);
  if (!x || !y) return false;
  const i = x.findIndex((n, k) => n !== y[k]); return i >= 0 && x[i] > y[i];
}
