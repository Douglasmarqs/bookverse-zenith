/**
 * "FavorFecharOsOlhos-2" → "Favor Fechar Os Olhos 2" (titles that came from
 * file names). Normal titles ("O McDonald's") are left alone: only words
 * with two or more humps are split.
 */
export function humanize(t: string) {
  // Dashes and underscores only stand for spaces in file-name titles
  // (no spaces at all); "Pré-história" keeps its hyphen.
  const base = /\s/.test(t.trim()) ? t : t.replace(/[_-]+/g, " ");
  return base
    .split(/\s+/)
    .map((w) =>
      /[a-zà-ÿ][A-ZÀ-Þ].*[a-zà-ÿ][A-ZÀ-Þ]/.test(w)
        ? w.replace(/([a-zà-ÿ])([A-ZÀ-Þ])/g, "$1 $2").replace(/([A-Za-zÀ-ÿ])(\d)/g, "$1 $2")
        : w,
    )
    .join(" ")
    .trim();
}
