type Material = { materialId: string; materialTitle: string };

function normalize(text: string) {
  return text.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();
}

/** Undefined means open search; null means the named source could not be resolved uniquely. */
export function resolveMaterial(question: string, materials: Material[]): Material | null | undefined {
  const text = normalize(question);
  const named = /(?:học liệu|tài liệu|snippet|material|document)\s+["“`]([^"”`]+)["”`]/u.exec(text)
    ?? /\bsnippet\s+([\w]+(?:[-_][\w]+)+)/u.exec(text);
  const matches = materials.filter(({ materialTitle }) => {
    const title = normalize(materialTitle);
    if (named) return title === normalize(named[1]);
    const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?<![\\p{L}\\p{N}_-])${escaped}(?![\\p{L}\\p{N}_-])`, "u").test(text);
  });
  if (matches.length === 1) return matches[0];
  return named || matches.length ? null : undefined;
}
