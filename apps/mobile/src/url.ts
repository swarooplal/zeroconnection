/** Media links come back as http://localhost:4000/..., which a phone cannot open. Point them at the address the app really uses. */
export function localizeUrls<T>(data: T, base: string): T {
  if (data === null || typeof data !== 'object') return data;
  let s = JSON.stringify(data);
  for (const origin of ['http://localhost:4000', 'http://127.0.0.1:4000']) if (origin !== base) s = s.split(origin).join(base);
  return JSON.parse(s) as T;
}
