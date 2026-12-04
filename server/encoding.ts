export function acceptsEncoding(request: Request, encoding: string) {
  const entries = request.headers.get('Accept-Encoding')?.toLowerCase().split(',') ?? [];
  let wildcard = false;
  for (const entry of entries) {
    const [name, ...parameters] = entry.trim().split(';');
    const quality = parameters.map((param) => param.trim()).find((param) => param.startsWith('q='));
    const accepted = quality === undefined || Number(quality.slice(2)) > 0;
    if (name === encoding) return accepted;
    if (name === '*') wildcard = accepted;
  }
  return wildcard;
}
