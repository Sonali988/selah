import type { ScriptureSearchMatch, VerseResult } from "../../shared/types";

const EN_STOP = new Set([
  "a", "an", "the", "and", "or", "of", "to", "in", "on", "for", "you", "your", "i", "me", "my", "we",
  "he", "she", "it", "this", "that", "man", "just", "because", "when", "what", "said", "think",
  "reason", "first", "second", "third", "fourth", "fifth", "let", "give", "with", "was", "were",
  "is", "are", "be", "his", "him", "her", "they", "them", "their", "not", "but", "from", "as", "at",
  "by", "who", "why", "should", "could", "would", "have", "has", "had", "do", "did", "does", "into",
  "about", "any", "up", "dont", "its", "im", "so", "if", "then", "than", "there", "here", "out",
  "our", "us", "shall", "unto", "will", "which", "been", "being", "over", "after", "before", "also",
  "very", "how", "where", "through", "again", "upon", "amen", "yes", "oh", "thou", "thee", "thy",
  "thine", "ye", "hath", "doth", "unto", "all", "can", "may", "must", "every", "some", "one",
  "okay", "yeah", "said", "says", "say", "like", "know", "get", "got", "going", "come", "came",
  // Romanized Hindi filler, so Hinglish lines do not match English verses on "main" or "hai".
  "hai", "hain", "hoon", "hun", "tha", "thi", "the", "aur", "kya", "kaha", "kahe", "kehte", "kar",
  "karo", "karna", "kiya", "mein", "main", "mai", "hum", "aap", "tum", "unka", "uska", "apne", "apna",
  "yeh", "woh", "voh", "nahi", "nahin", "bhi", "toh", "lekin", "agar", "jab", "tab", "ke", "ki", "ka",
  "ko", "se", "ne", "par", "pe", "sab", "kuch", "bahut", "hamesha", "abhi", "wala", "wale",
]);

const HI_STOP = new Set([
  "है", "हैं", "था", "थे", "थी", "हो", "होगा", "होगी", "होंगे", "और", "की", "के", "का", "को", "में",
  "से", "पर", "ने", "भी", "तो", "ही", "न", "नहीं", "यह", "वह", "ये", "वे", "जो", "कि", "इस", "उस",
  "इसी", "उसी", "एक", "हर", "तू", "तुम", "आप", "मैं", "हम", "मुझे", "हमें", "तेरे", "तेरा", "तेरी",
  "मेरा", "मेरे", "मेरी", "उसके", "उसकी", "उसका", "उन", "उनके", "अपने", "अपना", "अपनी", "कर", "करे",
  "करो", "करना", "किया", "रहा", "रहे", "रही", "लिये", "लिए", "क्योंकि", "जब", "तब", "सब", "कुछ",
  "ओर", "जिस", "जिसे", "क्या", "कोई", "वाला", "वाले", "गया", "गए", "दिया", "सा", "सी", "अब", "आमीन",
  "हाँ", "जी", "तो", "अगर", "लेकिन", "पर", "या",
  // Sermon framing ("वचन कहता है", "उसने कहा") rather than verse content.
  "उसने", "उन्होंने", "कहता", "कहते", "कहती", "कहा", "बोला", "बोले", "देखो", "भाइयों", "बहनों",
]);

const DEVANAGARI = /[\u0900-\u097F]/;

function stem(word: string): string {
  let w = word;
  if (w.length > 5 && (w.endsWith("eth") || w.endsWith("est"))) w = w.slice(0, -3);
  else if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
  else if (w.length > 5 && /(ches|shes|sses|xes|zes)$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 4 && w.endsWith("s") && !/(ss|us|is|as|ous)$/.test(w)) w = w.slice(0, -1);
  // meditate / meditating, believe / believed land on the same stem.
  if (w.length > 4 && w.endsWith("e")) w = w.slice(0, -1);
  return w;
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/for ever/g, "forever")
    .replace(/to-day/g, "today")
    .replace(/to day/g, "today")
    .replace(/\u093c/g, "")
    // BSI text has zero-width joiners inside conjuncts ("स्‍वरूप"); they would split the word.
    .replace(/[\u200b-\u200d\ufeff]/g, "");
}

export function tokenize(text: string): string[] {
  const out: string[] = [];
  for (const raw of normalize(text).split(/[^\p{L}\p{M}]+/u)) {
    if (!raw) continue;
    if (DEVANAGARI.test(raw)) {
      if (raw.length < 2 || HI_STOP.has(raw)) continue;
      out.push(raw);
      // स्वरूप / रूप, स्वभाव / भाव: preachers often drop the prefix.
      if (raw.startsWith("स्व") && raw.length >= 5) out.push(raw.slice(3));
      continue;
    }
    const word = raw.replace(/[^a-z]/g, "");
    if (word.length < 3 || EN_STOP.has(word)) continue;
    const s = stem(word);
    if (s.length < 3 || EN_STOP.has(s)) continue;
    out.push(s);
  }
  return out;
}

function stemOf(word: string): string {
  return tokenize(word)[0] ?? word;
}

/** A verse word that strongly confirms a hit even when the preacher did not say it. */
const COLLOCATION: [string, string[]][] = [
  ["stripes", ["healed"]],
  ["yesterday", ["forever", "today"]],
  ["perfect", ["gift"]],
  ["meditate", ["night"]],
].map(([key, partners]) => [stemOf(key as string), (partners as string[]).map(stemOf)]);

const ALIASES: { pattern: RegExp; key: string }[] = [
  { pattern: /jehovah[\s-]*(rapha|raphah|rapper|raffa)|god who heals|यहोवा\s*राफा/i, key: "2:15:26" },
];

export function verseKey(v: VerseResult): string {
  return `${v.bookNumber ?? v.book}:${v.chapter}:${v.verse}`;
}

export class VerseIndex {
  private readonly tokens: string[][];
  private readonly bigrams: Set<string>[];
  private readonly postings = new Map<string, number[]>();
  private readonly byKey = new Map<string, number>();

  constructor(readonly verses: VerseResult[]) {
    this.tokens = verses.map((v) => tokenize(v.text));
    this.bigrams = this.tokens.map((toks) => {
      const set = new Set<string>();
      for (let i = 1; i < toks.length; i++) set.add(`${toks[i - 1]} ${toks[i]}`);
      return set;
    });
    this.tokens.forEach((toks, i) => {
      for (const t of new Set(toks)) {
        let list = this.postings.get(t);
        if (!list) {
          list = [];
          this.postings.set(t, list);
        }
        list.push(i);
      }
    });
    verses.forEach((v, i) => this.byKey.set(verseKey(v), i));
  }

  get size(): number {
    return this.verses.length;
  }

  get(key: string): VerseResult | null {
    const i = this.byKey.get(key);
    return i == null ? null : this.verses[i]!;
  }

  idf(token: string): number {
    const df = this.postings.get(token)?.length ?? 0;
    return df ? Math.log(this.size / df) : 0;
  }

  /** Verses sharing the rarest query words, best first. */
  candidates(query: string[], limit = 400): number[] {
    const acc = new Map<number, number>();
    for (const t of query) {
      const list = this.postings.get(t);
      if (!list || list.length > this.size * 0.2) continue;
      const w = this.idf(t);
      for (const i of list) acc.set(i, (acc.get(i) ?? 0) + w);
    }
    return [...acc.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([i]) => i);
  }

  score(
    query: string[],
    queryBigrams: string[],
    i: number,
    sequence: string[] = query
  ): { score: number; matched: number; bonus: number } {
    const verseTokens = new Set(this.tokens[i]!);
    let score = 0;
    let matched = 0;
    for (const t of query) {
      if (!verseTokens.has(t)) continue;
      score += this.idf(t);
      matched += 1;
    }
    for (const b of queryBigrams) {
      if (this.bigrams[i]!.has(b)) score += 2;
    }
    let bonus = 0;
    const asked = new Set(query);
    for (const [key, partners] of COLLOCATION) {
      if (asked.has(key) && verseTokens.has(key) && partners.some((p) => verseTokens.has(p))) bonus += 5;
    }
    // Every word of a short highlight is in this verse.
    if (query.length >= 2 && matched === query.length) score += 6;
    // Words said in the verse's own order ("दास … धारण … मनुष्य") are a quote, not a coincidence.
    const ordered = inOrder(sequence, this.tokens[i]!);
    if (ordered >= 3) score += 4 * (ordered - 2);
    return { score: score + bonus, matched, bonus };
  }
}

/** Longest run of query words that appear in the verse in the same order (gaps allowed). */
function inOrder(query: string[], verse: string[]): number {
  if (query.length < 3 || verse.length < 3) return 0;
  let prev = new Array<number>(verse.length + 1).fill(0);
  for (const q of query.slice(0, 40)) {
    const cur = new Array<number>(verse.length + 1).fill(0);
    for (let j = 1; j <= verse.length; j++) {
      cur[j] = verse[j - 1] === q ? prev[j - 1]! + 1 : Math.max(prev[j]!, cur[j - 1]!);
    }
    prev = cur;
  }
  return prev[verse.length]!;
}

export interface ClauseSuggestions {
  clause: string;
  matches: ScriptureSearchMatch[];
}

export interface SuggestDeps {
  english: VerseIndex | null;
  hindi: VerseIndex | null;
}

export interface SuggestOptions {
  /** live = only confident hits; find = always return the closest verses. */
  mode: "live" | "find";
}

export function splitClauses(text: string): string[] {
  const marked = text
    .replace(/\b(?:first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th)\s+reason\b/gi, ". ")
    .replace(/([.?!;।|])\s*/g, "$1\n");
  return marked
    .split("\n")
    .map((s) => s.replace(/^[\s,.\-।|]+/, "").trim())
    .filter((s) => s.split(/\s+/).filter(Boolean).length >= 4);
}

function confidenceFor(score: number): number {
  return Math.min(0.95, 1 - Math.exp(-score / 12));
}

type Hit = { key: string; score: number; matched: number; bonus: number; alias?: boolean };

function searchPart(index: VerseIndex, text: string, out: Map<string, Hit>) {
  const seq = tokenize(text);
  const query = [...new Set(seq)];
  if (!query.length) return;
  const bigrams: string[] = [];
  for (let i = 1; i < seq.length; i++) bigrams.push(`${seq[i - 1]} ${seq[i]}`);
  for (const i of index.candidates(query)) {
    const s = index.score(query, bigrams, i, seq);
    if (s.matched === 0) continue;
    const key = verseKey(index.verses[i]!);
    const prev = out.get(key);
    if (!prev || s.score > prev.score) out.set(key, { key, ...s });
  }
}

function latinPart(text: string): string {
  return text.replace(/[\u0900-\u097F]+/g, " ");
}

function devanagariPart(text: string): string {
  return (text.match(/[\u0900-\u097F]+/g) ?? []).join(" ");
}

function toMatch(hit: Hit, deps: SuggestDeps, confidence: number): ScriptureSearchMatch | null {
  const en = deps.english?.get(hit.key) ?? null;
  const hi = deps.hindi?.get(hit.key) ?? null;
  const primary = en ?? hi;
  if (!primary) return null;
  const other = en ? hi : null;
  return {
    reference: primary.reference,
    version: primary.version,
    text: primary.text,
    confidence,
    matchType: hit.alias ? "semantic" : "fts",
    secondary: other ? { version: other.version, text: other.text } : undefined,
  };
}

export function buildSuggestions(
  text: string,
  deps: SuggestDeps,
  options: SuggestOptions = { mode: "live" }
): ClauseSuggestions[] {
  const find = options.mode === "find";
  const clauses = find ? [text.trim()].filter(Boolean) : splitClauses(text);
  const shown = new Set<string>();
  const suggestions: ClauseSuggestions[] = [];

  for (const clause of clauses) {
    const hits = new Map<string, Hit>();
    const latin = latinPart(clause);
    const dev = devanagariPart(clause);
    if (deps.english && latin.trim()) searchPart(deps.english, latin, hits);
    if (deps.hindi && dev.trim()) searchPart(deps.hindi, dev, hits);

    for (const alias of ALIASES) {
      if (!alias.pattern.test(clause)) continue;
      hits.set(alias.key, { key: alias.key, score: 30, matched: 2, bonus: 0, alias: true });
    }

    const ranked = [...hits.values()].sort((a, b) => b.score - a.score);
    const best = ranked[0]?.score ?? 0;
    // Live lines are long and full of common words, so they need more evidence than a highlight.
    const confident = ranked.filter((h) => {
      if (h.score < best * 0.55) return false;
      if (h.alias || h.bonus > 0) return true;
      return find ? h.score >= 12 && h.matched >= 2 : h.score >= 20 && h.matched >= 3;
    });

    let chosen: { hit: Hit; confidence: number }[];
    if (confident.length) {
      chosen = confident.slice(0, find ? 5 : 3).map((hit) => ({ hit, confidence: confidenceFor(hit.score) }));
    } else if (find) {
      chosen = ranked
        .slice(0, 3)
        .map((hit) => ({ hit, confidence: confidenceFor(hit.score) * 0.7 }))
        .filter((c) => c.confidence >= 0.3);
    } else {
      chosen = [];
    }

    const matches: ScriptureSearchMatch[] = [];
    for (const { hit, confidence } of chosen) {
      if (!find && shown.has(hit.key)) continue;
      const m = toMatch(hit, deps, confidence);
      if (!m) continue;
      shown.add(hit.key);
      matches.push(m);
    }
    if (matches.length) suggestions.push({ clause, matches });
  }

  return suggestions;
}
