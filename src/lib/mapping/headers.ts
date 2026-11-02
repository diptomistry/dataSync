const SYNONYM_GROUPS = [
  ["customer id", "client id", "cust id", "customer number", "client number"],
  ["first name", "given name", "forename"],
  ["last name", "surname", "family name"],
  ["email", "email address", "e mail"],
  ["phone", "phone number", "contact number", "mobile", "mobile number", "telephone"],
  ["registration date", "registered date", "signup date", "sign up date"],
  ["status", "account status", "customer status"],
  ["address", "street address", "mailing address"],
  ["city", "town"],
  ["postal code", "zip", "zip code", "postcode"],
];

const CANONICAL = new Map<string, string>();
SYNONYM_GROUPS.forEach((group) => {
  const canonical = group[0];
  if (!canonical) return;
  group.forEach((phrase) => CANONICAL.set(phrase, canonical));
});

export function normalizeHeader(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll("&", " and ")
    .replace(/[_./-]+/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function canonicalHeader(value: string): string {
  const normalized = normalizeHeader(value);
  return CANONICAL.get(normalized) ?? normalized;
}

export function levenshtein(left: string, right: string): number {
  if (left === right) return 0;
  if (!left.length) return right.length;
  if (!right.length) return left.length;
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  const current = Array<number>(right.length + 1).fill(0);
  for (let i = 1; i <= left.length; i += 1) {
    current[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      current[j] = Math.min(
        (current[j - 1] ?? 0) + 1,
        (previous[j] ?? 0) + 1,
        (previous[j - 1] ?? 0) + cost,
      );
    }
    for (let j = 0; j <= right.length; j += 1) previous[j] = current[j] ?? 0;
  }
  return previous[right.length] ?? 0;
}

export function headerSimilarity(left: string, right: string): number {
  const max = Math.max(left.length, right.length);
  if (max === 0) return 1;
  return 1 - levenshtein(left, right) / max;
}

export function scoreHeaders(
  source: string,
  target: string,
): { confidence: number; reason: string } | null {
  const left = normalizeHeader(source);
  const right = normalizeHeader(target);
  if (!left || !right) return null;
  if (left === right) {
    return { confidence: 0.99, reason: "Headers match after lowercasing." };
  }
  if (canonicalHeader(left) === canonicalHeader(right)) {
    return { confidence: 0.93, reason: "Headers match a known business synonym." };
  }
  const leftTokens = new Set(left.split(" "));
  const rightTokens = new Set(right.split(" "));
  const shared = [...leftTokens].filter((token) => rightTokens.has(token)).length;
  const union = new Set([...leftTokens, ...rightTokens]).size;
  const subset =
    [...leftTokens].every((token) => rightTokens.has(token)) ||
    [...rightTokens].every((token) => leftTokens.has(token));
  if (subset && shared > 0 && union > 1) {
    return {
      confidence: 0.8,
      reason: "One header contains the words of the other.",
    };
  }
  const similarity = headerSimilarity(left, right);
  if (similarity >= 0.84) {
    return {
      confidence: Number((similarity * 0.9).toFixed(2)),
      reason: "Headers are textually similar.",
    };
  }
  return null;
}
