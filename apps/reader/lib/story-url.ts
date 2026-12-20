// Keep identifiers, signed parameters and hash routes intact. Use only for comparison.
export function articleKey(value?: string | null) {
  if (!value || !/^https?:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_.*|fbclid|gclid|msclkid)$/i.test(key)) url.searchParams.delete(key);
    }
    if (!url.hash.startsWith("#/") && !url.hash.startsWith("#!")) url.hash = "";
    return url.pathname === "/" && !url.search && !url.hash ? null : url.href;
  } catch {
    return null;
  }
}
