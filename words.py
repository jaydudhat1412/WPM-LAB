"""Word lists for race passages (lowercase a-z only)."""
import random

EASY = [
    "the", "and", "you", "that", "was", "for", "are", "with",
    "his", "they", "this", "have", "from", "one", "had", "word",
    "but", "not", "what", "all", "were", "when", "your", "can",
    "said", "there", "use", "each", "which", "she", "how", "their",
    "will", "other", "about", "out", "many", "then", "them", "these",
    "some", "her", "would", "make", "like", "him", "into", "time",
    "has", "look", "two", "more", "write", "see", "number", "way",
    "could", "people", "my", "than", "first", "water", "been", "call",
    "who", "oil", "its", "now", "find", "long", "down", "day",
    "did", "get", "come", "made", "may", "part", "over", "new",
    "sound", "take", "only", "little", "work", "know", "place", "year",
    "live", "me", "back", "give", "most", "very", "after", "thing",
    "our", "just", "name", "good", "man", "think", "say", "great",
    "where", "help", "through", "much", "before", "line", "right", "too",
    "mean", "old", "any", "same", "tell", "boy", "follow", "came",
    "want", "show", "also", "around", "form", "three", "small", "set",
    "put", "end", "does", "another", "well", "large", "must", "big",
    "even", "such", "because", "turn", "here", "why", "ask", "went",
    "men", "read", "need", "land", "different", "home", "us", "move",
    "try", "kind", "hand", "picture", "again", "change", "off", "play",
    "spell", "air", "away", "animal", "house", "point", "page", "letter",
    "mother", "answer", "found", "study", "still", "learn", "should", "world",
    "high", "every", "near", "add", "food", "between", "own", "below",
    "country", "plant", "last", "school", "father", "keep", "tree", "never",
    "start", "city", "earth", "eye", "light", "thought", "head", "under",
    "story", "saw", "left", "few", "while", "along", "might", "close",
    "something", "seem", "next", "hard", "open", "example", "begin", "life",
    "always", "those", "both", "paper", "together", "got", "group", "often",
    "run", "important", "until", "children", "side", "feet", "car", "mile",
    "night", "walk", "white", "sea", "began", "grow", "took", "river",
    "four", "carry", "state", "once", "book", "hear", "stop", "without",
    "second", "late", "miss", "idea", "enough", "eat", "face", "watch",
    "far", "real", "almost", "let", "above", "girl", "sometimes", "mountain",
    "cut", "young", "talk", "soon", "list", "song", "being", "leave",
    "family",
]

MEDIUM = [
    "window", "garden", "morning", "evening", "kitchen", "library", "bridge", "forest",
    "river", "mountain", "winter", "summer", "autumn", "spring", "planet", "market",
    "station", "village", "castle", "island", "harbor", "ticket", "letter", "pocket",
    "mirror", "candle", "basket", "blanket", "button", "pencil", "bottle", "camera",
    "silver", "golden", "purple", "orange", "yellow", "simple", "gentle", "careful",
    "quiet", "sudden", "steady", "bright", "heavy", "narrow", "shallow", "smooth",
    "rough", "ancient", "modern", "single", "double", "common", "secret", "famous",
    "honest", "curious", "clever", "patient", "proper", "ready", "rapid", "active",
    "alive", "alone", "angry", "anxious", "awake", "aware", "basic", "brave",
    "brief", "broad", "busy", "calm", "certain", "cheap", "clean", "clear",
    "close", "cold", "cool", "correct", "crazy", "crowded", "curved", "daily",
    "dark", "dead", "dear", "deep", "dirty", "distant", "early", "empty",
    "equal", "exact", "fair", "false", "fancy", "final", "firm", "fixed",
    "flat", "fluffy", "foreign", "formal", "fresh", "friendly", "funny", "general",
    "giant", "global", "grand", "grateful", "happy", "hungry", "ideal", "junior",
    "known", "later", "lazy", "legal", "likely", "lively", "local", "lonely",
    "loose", "loud", "lovely", "lucky", "major", "mild", "mixed", "natural",
    "neat", "nervous", "noisy", "normal", "obvious", "official", "pale", "plain",
    "pleasant", "polite", "popular", "pretty", "private", "proud", "public", "quick",
    "rare", "ripe", "round", "royal", "safe", "salty", "scary", "serious",
    "sharp", "shiny", "short", "silent", "silly", "slim", "slow", "smart",
    "soft", "solid", "sorry", "sour", "special", "strange", "strict", "strong",
    "sunny", "sweet", "thick", "thin", "tight", "tiny", "tough", "unique",
    "upper", "usual", "vast", "warm", "weak", "whole", "wide", "wild",
    "wise", "carry", "listen", "travel", "borrow", "gather", "follow", "create",
    "deliver", "explain", "imagine", "measure", "notice", "prepare", "protect", "refuse",
    "remember", "return", "search", "select", "settle", "support", "teach", "thank",
    "wander", "whisper", "wonder",
]

HARD = [
    "extraordinary", "comfortable", "responsibility", "development", "environment", "opportunity", "relationship", "understanding",
    "information", "experience", "performance", "technology", "organization", "communication", "temperature", "imagination",
    "adventure", "atmosphere", "boundary", "calculate", "celebrate", "challenge", "character", "collection",
    "community", "complicated", "conclusion", "confidence", "consider", "construct", "continuous", "convenient",
    "creative", "curiosity", "decision", "definite", "delicate", "democracy", "departure", "determine",
    "difficult", "direction", "discipline", "discovery", "distance", "education", "electric", "emergency",
    "encourage", "engineer", "enormous", "entertain", "especially", "establish", "evidence", "exchange",
    "exciting", "executive", "exercise", "expensive", "explanation", "familiar", "fantastic", "favorite",
    "financial", "flexible", "foundation", "frequently", "generation", "generous", "government", "guarantee",
    "guidance", "happiness", "historical", "hospital", "identify", "illustrate", "immediate", "important",
    "improve", "incredible", "independent", "individual", "influence", "instrument", "intelligence", "interesting",
    "introduce", "investigate", "knowledge", "landscape", "language", "laboratory", "literature", "magnificent",
    "maintain", "material", "mechanical", "memorable", "merchant", "mysterious", "necessary", "neighborhood",
    "objective", "observe", "occasion", "ordinary", "original", "particular", "passenger", "peaceful",
    "personal", "philosophy", "physical", "pleasure", "political", "possible", "powerful", "practical",
    "precious", "pressure", "primary", "principle", "privilege", "probably", "professional", "programming",
    "progress", "promise", "properly", "protection", "psychology", "quality", "question", "reasonable",
    "recognize", "recommend", "reflection", "remarkable", "represent", "reputation", "research", "resource",
    "response", "restaurant", "revolution", "scientific", "secondary", "separate", "sequence", "significant",
    "situation", "solution", "specific", "standard", "strategy", "structure", "successful", "sufficient",
    "surprising", "survival", "sympathy", "telescope", "temporary", "tradition", "transport", "tremendous",
    "unexpected", "universe", "valuable", "variety", "vegetable", "victory", "vocabulary", "workshop",
    "yesterday",
]



def make_text(n_words: int = 40) -> str:
    """Random lowercase passage; the same word never appears twice within three words."""
    pool = EASY + MEDIUM
    out: list[str] = []
    while len(out) < n_words:
        w = random.choice(pool)
        if w in out[-3:]:
            continue
        out.append(w)
    return " ".join(out)
