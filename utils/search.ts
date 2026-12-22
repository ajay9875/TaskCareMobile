export type Searchable = {
  title?: string;
  name?: string;
  artist?: string;
  album?: string;
  genre?: string;
};

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // strip diacritics
    .trim();
}

/** Levenshtein distance — number of single-char edits to turn a into b. */
function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  let prev = new Array(n + 1);
  let cur = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    [prev, cur] = [cur, prev];
  }
  return prev[n];
}

/** Trigram similarity 0..1 (looser, good for word-order-insensitive matches). */
function trigrams(s: string): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i < s.length - 2; i++) out.add(s.slice(i, i + 3));
  return out;
}

function trigramSim(a: string, b: string): number {
  const ta = trigrams(a);
  const tb = trigrams(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  return inter / (ta.size + tb.size - inter);
}

/**
 * Similarity 0..1 between one query token and one field.
 * Combines: exact, prefix, substring, Levenshtein on closest word,
 * and trigram similarity on the whole field.
 */
function tokenFieldScore(token: string, field: string): number {
  if (!field || !token) return 0;

  // 1. exact
  if (field === token) return 1.0;

  // 2. prefix
  if (field.startsWith(token)) return 0.95;

  // 3. substring
  if (field.includes(token)) return 0.85;

  // 4. Levenshtein against each word
  const words = field.split(/\s+/).filter(Boolean);
  let bestLev = 0;
  for (const w of words) {
    // skip words whose length differs too much
    if (
      Math.abs(w.length - token.length) >
      Math.max(2, Math.floor(token.length * 0.6))
    )
      continue;

    const dist = levenshtein(token, w);
    const sim = 1 - dist / Math.max(token.length, w.length);
    bestLev = Math.max(bestLev, sim);

    // also try token vs prefix of word (handles "murt" vs "murti")
    const plen = Math.min(token.length, w.length);
    const pdist = levenshtein(token, w.slice(0, plen));
    const psim = 1 - pdist / Math.max(token.length, plen);
    bestLev = Math.max(bestLev, psim);
  }

  // 5. Trigram similarity on the whole field (helps for scrambled-order / multi-word)
  const bestTri = trigramSim(token, field);

  // 6. Also trigram against each word (more targeted than whole-field trigram)
  let bestWordTri = 0;
  for (const w of words) {
    bestWordTri = Math.max(bestWordTri, trigramSim(token, w));
  }

  // Combine — take the strongest signal
  return Math.max(bestLev, bestTri * 0.9, bestWordTri);
}

const MIN_SIMILARITY = 0.3; // lower threshold → more typos accepted

export function scoreItem(
  item: Searchable,
  tokens: string[],
): { score: number; matchedAll: boolean } {
  const fields: Array<[string, number]> = [
    [normalize(item.title ?? ""), 10],
    [normalize(item.name ?? ""), 10],
    [normalize(item.artist ?? ""), 6],
    [normalize(item.album ?? ""), 4],
    [normalize(item.genre ?? ""), 2],
  ];

  let score = 0;
  let matchedAll = true;

  for (const t of tokens) {
    let bestForToken = 0;
    for (const [field, weight] of fields) {
      const s = tokenFieldScore(t, field);
      if (s > 0) bestForToken = Math.max(bestForToken, s * weight);
    }
    if (bestForToken === 0) matchedAll = false;
    score += bestForToken;
  }

  return { score, matchedAll };
}

export function matchesQuery(item: Searchable, query: string): boolean {
  const tokens = normalize(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;

  const fields = [item.title, item.name, item.artist, item.album, item.genre]
    .filter(Boolean)
    .map((v) => normalize(String(v)));

  return tokens.every((t) =>
    fields.some((f) => tokenFieldScore(t, f) >= MIN_SIMILARITY),
  );
}

export function filterByQuery<T extends Searchable>(
  items: T[] | undefined | null,
  query: string,
): T[] {
  const list = items ?? [];
  const tokens = normalize(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return list;

  return list
    .map((item) => {
      const { score, matchedAll } = scoreItem(item, tokens);
      return { item, score, matchedAll };
    })
    .filter(({ matchedAll }) => matchedAll)
    .sort((a, b) => b.score - a.score)
    .map(({ item }) => item);
}
