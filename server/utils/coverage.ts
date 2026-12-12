/**
 * Detects facts the client already supplied so we do not ask for them again.
 * A question is skipped only when every topic it asks about is already present.
 */

const RULES: Array<{ ask: RegExp; known: RegExp }> = [
  {
    ask: /\b(target audience|who is this for|who will use|primary audience|who is your audience|who is the audience|who are the users)\b/i,
    known: /\b(students?|customers?|patients?|teachers?|parents?|managers?|riders?|visitors?|employees?|staff|clients?)\b/i
  },
  {
    ask: /\bbudget\b/i,
    known: /\bbudget\b[^.\n]{0,80}[$£€₹]\s?\d|[$£€₹]\s?\d[^.\n]{0,40}\bbudget\b/i
  },
  {
    ask: /\bwhen do you want to launch\b|\btarget launch date\b|\bfixed date\b|\bwhen do you want\b/i,
    known: /\b\d+\s*(?:day|days|week|weeks|month|months|year|years)\b/i
  },
  {
    ask: /\bwhich payment methods\b|\bpayment methods must\b/i,
    known: /\b(stripe|paypal|razorpay|upi|cash on delivery|apple pay|google pay)\b/i
  },
  {
    ask: /\bauthentication\b|\bguest orders\b/i,
    known: /\b(user accounts?|customer accounts?|authentication|guest checkout)\b/i
  },
  {
    ask: /options such as size|size, colour or custom fields|size, color or custom fields/i,
    known: /\bsizes?\b/i
  },
  {
    ask: /\bmobile shopping\b/i,
    known: /\bmobile[- ]friendly\b|\bresponsive\b/i
  },
  {
    ask: /\blive rider location\b/i,
    known: /\brider\b[^.\n]{0,40}\blive\b|\blive\b[^.\n]{0,40}\brider\b|\btrack\b[^.\n]{0,40}\brider\b/i
  },
  {
    ask: /\bdifferent roles\b|\brole-based access\b/i,
    known: /\brole-based\b/i
  }
];

const STOP = new Set([
  'what', 'which', 'when', 'where', 'who', 'whom', 'whose', 'why', 'how', 'does', 'did',
  'this', 'that', 'these', 'those', 'with', 'from', 'your', 'you', 'our', 'their', 'they',
  'them', 'should', 'would', 'could', 'will', 'need', 'needs', 'have', 'has', 'about',
  'into', 'over', 'under', 'than', 'then', 'also', 'just', 'only', 'please', 'there',
  'here', 'any', 'some', 'not', 'yes', 'its', 'been', 'being', 'were', 'was', 'are'
]);

export function knownCorpus(request: string, answers: Array<{ answer: string }>): string {
  return [request, ...answers.map((turn) => turn.answer)].filter(Boolean).join('\n');
}

export function alreadyProvided(questionText: string, corpus: string): boolean {
  const matched = RULES.filter((rule) => rule.ask.test(questionText));
  if (matched.length === 0) return false;
  return matched.every((rule) => rule.known.test(corpus));
}

export function significantTokens(text: string): Set<string> {
  return new Set((text.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((token) => !STOP.has(token)));
}

export function tooSimilar(left: string, right: string): boolean {
  if (left.trim().toLowerCase() === right.trim().toLowerCase()) return true;
  const a = significantTokens(left);
  const b = significantTokens(right);
  if (a.size < 3 || b.size < 3) return false;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared += 1;
  return shared / Math.min(a.size, b.size) >= 0.75;
}
