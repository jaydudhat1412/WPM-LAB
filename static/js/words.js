/* Word pools and paragraph generator for typing practice and bot races. */

import { capitalize, pick, randInt } from './utils.js?v=15';

export const WORDS = {
  easy: [
    "the", "and", "you", "that", "was", "for", "are", "with", "his", "they", "this", "have",
    "from", "one", "had", "word", "but", "not", "what", "all", "were", "when", "your", "can",
    "said", "there", "use", "each", "which", "she", "how", "their", "will", "other", "about",
    "out", "many", "then", "them", "these", "some", "her", "would", "make", "like", "him",
    "into", "time", "has", "look", "two", "more", "write", "see", "number", "way", "could",
    "people", "my", "than", "first", "water", "been", "call", "who", "oil", "its", "now", "find",
    "long", "down", "day", "did", "get", "come", "made", "may", "part", "over", "new", "sound",
    "take", "only", "little", "work", "know", "place", "year", "live", "me", "back", "give",
    "most", "very", "after", "thing", "our", "just", "name", "good", "man", "think", "say",
    "great", "where", "help", "through", "much", "before", "line", "right", "too", "mean", "old",
    "any", "same", "tell", "boy", "follow", "came", "want", "show", "also", "around", "form",
    "three", "small", "set", "put", "end", "does", "another", "well", "large", "must", "big",
    "even", "such", "because", "turn", "here", "why", "ask", "went", "men", "read", "need",
    "land", "different", "home", "us", "move", "try", "kind", "hand", "picture", "again",
    "change", "off", "play", "spell", "air", "away", "animal", "house", "point", "page",
    "letter", "mother", "answer", "found", "study", "still", "learn", "should", "world", "high",
    "every", "near", "add", "food", "between", "own", "below", "country", "plant", "last",
    "school", "father", "keep", "tree", "never", "start", "city", "earth", "eye", "light",
    "thought", "head", "under", "story", "saw", "left", "few", "while", "along", "might",
    "close", "something", "seem", "next", "hard", "open", "example", "begin", "life", "always",
    "those", "both", "paper", "together", "got", "group", "often", "run", "important", "until",
    "children", "side", "feet", "car", "mile", "night", "walk", "white", "sea", "began", "grow",
    "took", "river", "four", "carry", "state", "once", "book", "hear", "stop", "without",
    "second", "late", "miss", "idea", "enough", "eat", "face", "watch", "far", "real", "almost",
    "let", "above", "girl", "sometimes", "mountain", "cut", "young", "talk", "soon", "list",
    "song", "being", "leave", "family",
  ],
  medium: [
    "window", "garden", "morning", "evening", "kitchen", "library", "bridge", "forest", "river",
    "mountain", "winter", "summer", "autumn", "spring", "planet", "market", "station", "village",
    "castle", "island", "harbor", "ticket", "letter", "pocket", "mirror", "candle", "basket",
    "blanket", "button", "pencil", "bottle", "camera", "silver", "golden", "purple", "orange",
    "yellow", "simple", "gentle", "careful", "quiet", "sudden", "steady", "bright", "heavy",
    "narrow", "shallow", "smooth", "rough", "ancient", "modern", "single", "double", "common",
    "secret", "famous", "honest", "curious", "clever", "patient", "proper", "ready", "rapid",
    "active", "alive", "alone", "angry", "anxious", "awake", "aware", "basic", "brave", "brief",
    "broad", "busy", "calm", "certain", "cheap", "clean", "clear", "close", "cold", "cool",
    "correct", "crazy", "crowded", "curved", "daily", "dark", "dead", "dear", "deep", "dirty",
    "distant", "early", "empty", "equal", "exact", "fair", "false", "fancy", "final", "firm",
    "fixed", "flat", "fluffy", "foreign", "formal", "fresh", "friendly", "funny", "general",
    "giant", "global", "grand", "grateful", "happy", "hungry", "ideal", "junior", "known",
    "later", "lazy", "legal", "likely", "lively", "local", "lonely", "loose", "loud", "lovely",
    "lucky", "major", "mild", "mixed", "natural", "neat", "nervous", "noisy", "normal",
    "obvious", "official", "pale", "plain", "pleasant", "polite", "popular", "pretty", "private",
    "proud", "public", "quick", "rare", "ripe", "round", "royal", "safe", "salty", "scary",
    "serious", "sharp", "shiny", "short", "silent", "silly", "slim", "slow", "smart", "soft",
    "solid", "sorry", "sour", "special", "strange", "strict", "strong", "sunny", "sweet",
    "thick", "thin", "tight", "tiny", "tough", "unique", "upper", "usual", "vast", "warm",
    "weak", "whole", "wide", "wild", "wise", "carry", "listen", "travel", "borrow", "gather",
    "follow", "create", "deliver", "explain", "imagine", "measure", "notice", "prepare",
    "protect", "refuse", "remember", "return", "search", "select", "settle", "support", "teach",
    "thank", "wander", "whisper", "wonder",
  ],
  hard: [
    "extraordinary", "comfortable", "responsibility", "development", "environment",
    "opportunity", "relationship", "understanding", "information", "experience", "performance",
    "technology", "organization", "communication", "temperature", "imagination", "adventure",
    "atmosphere", "boundary", "calculate", "celebrate", "challenge", "character", "collection",
    "community", "complicated", "conclusion", "confidence", "consider", "construct",
    "continuous", "convenient", "creative", "curiosity", "decision", "definite", "delicate",
    "democracy", "departure", "determine", "difficult", "direction", "discipline", "discovery",
    "distance", "education", "electric", "emergency", "encourage", "engineer", "enormous",
    "entertain", "especially", "establish", "evidence", "exchange", "exciting", "executive",
    "exercise", "expensive", "explanation", "familiar", "fantastic", "favorite", "financial",
    "flexible", "foundation", "frequently", "generation", "generous", "government", "guarantee",
    "guidance", "happiness", "historical", "hospital", "identify", "illustrate", "immediate",
    "important", "improve", "incredible", "independent", "individual", "influence", "instrument",
    "intelligence", "interesting", "introduce", "investigate", "knowledge", "landscape",
    "language", "laboratory", "literature", "magnificent", "maintain", "material", "mechanical",
    "memorable", "merchant", "mysterious", "necessary", "neighborhood", "objective", "observe",
    "occasion", "ordinary", "original", "particular", "passenger", "peaceful", "personal",
    "philosophy", "physical", "pleasure", "political", "possible", "powerful", "practical",
    "precious", "pressure", "primary", "principle", "privilege", "probably", "professional",
    "programming", "progress", "promise", "properly", "protection", "psychology", "quality",
    "question", "reasonable", "recognize", "recommend", "reflection", "remarkable", "represent",
    "reputation", "research", "resource", "response", "restaurant", "revolution", "scientific",
    "secondary", "separate", "sequence", "significant", "situation", "solution", "specific",
    "standard", "strategy", "structure", "successful", "sufficient", "surprising", "survival",
    "sympathy", "telescope", "temporary", "tradition", "transport", "tremendous", "unexpected",
    "universe", "valuable", "variety", "vegetable", "victory", "vocabulary", "workshop",
    "yesterday",
  ],
};

export function buildText(o) {
  let pool;
  if (o.difficulty === 'mixed') pool = WORDS.easy.concat(WORDS.medium);
  else pool = WORDS[o.difficulty] || WORDS.medium;

  const out = [];
  let length = 0;
  let count = 0;
  let last = '';
  let beforeLast = '';
  const selectedCount = (o.caps ? 1 : 0) + (o.nums ? 1 : 0) + (o.punct ? 1 : 0);
  const isMixed = selectedCount >= 2;
  const hasCaps = !!o.caps;
  const hasNums = !!o.nums;
  const hasPunct = !!o.punct;
  let capNext = hasCaps;
  let sentenceLeft = randInt(5, 10);
  const MIXED_ACRONYMS = ['API', 'HTTP', 'URL', 'CSS', 'HTML', 'JSON', 'SQL', 'SSH', 'TCP', 'IP', 'RAM', 'CPU', 'AI', 'OS'];
  const MIXED_SYMBOLS = ['@', '#', '$', '%', '&', '*', '+', '=', '/', '_'];

  const done = () => (o.words ? count >= o.words : length >= o.chars);
  while (!done()) {
    const base = pool[Math.floor(Math.random() * pool.length)];
    if (base === last || base === beforeLast) continue;
    beforeLast = last;
    last = base;
    let w = base;

    if (isMixed && Math.random() < 0.16) {
      const r = Math.random();
      if (r < 0.28) {
        w = pick(MIXED_ACRONYMS);
      } else if (r < 0.52) {
        const sym = pick(MIXED_SYMBOLS);
        if (sym === '$' || sym === '#') w = sym + randInt(1, 999);
        else if (sym === '%') w = `${randInt(1, 100)}%`;
        else if (sym === '@') w = `@${base}`;
        else if (sym === '_') w = `${base}_${pick(pool).slice(0, 4)}`;
        else w = base + sym + randInt(1, 9);
      } else if (r < 0.74) {
        w = pick([`v${randInt(1, 5)}.${randInt(0, 9)}`, String(randInt(10, 999)), String(randInt(1990, 2030))]);
      } else {
        w = pick([`"${base}"`, `(${base})`, `'${base}'`]);
      }
    } else if (hasNums && Math.random() < 0.12) {
      w = String(Math.random() < 0.4 ? randInt(1, 99) : randInt(100, 9999));
    } else if (hasCaps && (capNext || Math.random() < 0.14)) {
      w = capitalize(w);
    }

    capNext = false;
    sentenceLeft--;
    if (hasPunct) {
      if (sentenceLeft <= 0) {
        w += pick(['.', '.', '.', '?', '!']);
        sentenceLeft = randInt(5, 10);
        capNext = hasCaps;
      } else if (Math.random() < 0.12) {
        w += Math.random() < 0.85 ? ',' : (Math.random() < 0.5 ? ';' : ':');
      }
    }
    out.push(w);
    length += w.length + 1;
    count++;
  }
  let text = out.join(' ');
  if (hasPunct && !/[.?!]$/.test(text)) text = `${text.replace(/[,;:]$/, '')}.`;
  return text;
}
