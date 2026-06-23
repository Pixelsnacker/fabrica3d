import { ENV } from "./env";

/**
 * Embedding-Schicht für die semantische Suche im Recall-Modul.
 *
 * Strategie:
 *  1. Wenn ein OpenAI-kompatibler Embedding-Endpoint (Forge) erreichbar ist,
 *     wird dieser genutzt – echte semantische Vektoren.
 *  2. Andernfalls greift ein deterministisches lokales Lexikal-Embedding
 *     (Hashing über Wörter + Zeichen-Trigramme). Das funktioniert ohne Netz,
 *     ist reproduzierbar und liefert brauchbare Ähnlichkeiten für kurze Texte.
 *
 * Damit ist die Suche immer funktionsfähig – auch ohne externen Dienst.
 */

export const LOCAL_EMBED_DIM = 384;
export const LOCAL_MODEL_TAG = `local-hash-${LOCAL_EMBED_DIM}`;

const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL ?? "text-embedding-3-small";

export type Embedding = {
  vector: number[];
  model: string;
};

function resolveEmbeddingUrl(): string | null {
  const base = ENV.forgeApiUrl && ENV.forgeApiUrl.trim().length > 0
    ? ENV.forgeApiUrl.replace(/\/$/, "")
    : "https://forge.manus.im";
  if (!ENV.forgeApiKey) return null;
  return `${base}/v1/embeddings`;
}

/** Einfaches, deterministisches 32-Bit-Hashing (FNV-1a). */
function hash32(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function tokenize(text: string): string[] {
  // Bewusst ohne Unicode-Property-Escapes (\p{…}), damit der Typecheck ohne
  // erhöhtes Compile-Target auskommt. Für Deutsch deckt Latin-1 alles ab.
  return text
    .toLowerCase()
    .replace(/[^0-9a-zà-öø-ÿ\s]/g, " ")
    .split(/\s+/)
    .filter(t => t.length > 0);
}

/** Lokales Embedding: Wörter + Zeichen-Trigramme in einen festen Vektor hashen. */
export function localEmbedding(text: string): number[] {
  const vec = new Array<number>(LOCAL_EMBED_DIM).fill(0);
  const add = (token: string, weight: number) => {
    const h = hash32(token);
    const idx = h % LOCAL_EMBED_DIM;
    // Vorzeichen aus einem zweiten Hash-Bit – reduziert Kollisions-Bias.
    const sign = (hash32("s:" + token) & 1) === 0 ? 1 : -1;
    vec[idx] += sign * weight;
  };

  const tokens = tokenize(text);
  for (const tok of tokens) {
    add(tok, 1);
    // Zeichen-Trigramme fangen Tippfehler/Wortvarianten ab.
    const padded = `#${tok}#`;
    for (let i = 0; i + 3 <= padded.length; i++) {
      add("3:" + padded.slice(i, i + 3), 0.5);
    }
  }

  // L2-Normalisierung.
  let norm = 0;
  for (const v of vec) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  return vec.map(v => v / norm);
}

async function remoteEmbedding(text: string): Promise<number[] | null> {
  const url = resolveEmbeddingUrl();
  if (!url) return null;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${ENV.forgeApiKey}`,
      },
      body: JSON.stringify({ model: EMBEDDING_MODEL, input: text.slice(0, 8000) }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      data?: Array<{ embedding?: number[] }>;
    };
    const vector = data?.data?.[0]?.embedding;
    if (Array.isArray(vector) && vector.length > 0) return vector;
    return null;
  } catch {
    return null;
  }
}

/** Erzeugt ein Embedding (remote bevorzugt, sonst lokaler Fallback). */
export async function embedText(text: string): Promise<Embedding> {
  const clean = (text ?? "").trim();
  if (!clean) {
    return { vector: localEmbedding(""), model: LOCAL_MODEL_TAG };
  }
  const remote = await remoteEmbedding(clean);
  if (remote) {
    return { vector: remote, model: EMBEDDING_MODEL };
  }
  return { vector: localEmbedding(clean), model: LOCAL_MODEL_TAG };
}

/** Cosine-Similarity zweier gleich langer Vektoren. */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a || !b || a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/** Lexikalische Überlappung (Jaccard über Tokens) – als robuster Mischfaktor. */
export function lexicalOverlap(query: string, text: string): number {
  const a = new Set(tokenize(query));
  const b = new Set(tokenize(text));
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  a.forEach(t => {
    if (b.has(t)) inter++;
  });
  return inter / (a.size + b.size - inter);
}

/**
 * Mischscore aus semantischer Cosine-Ähnlichkeit und lexikalischer Überlappung.
 * Fällt die Vektor-Ähnlichkeit aus (z. B. inkompatible Dimensionen), trägt
 * weiterhin die lexikalische Komponente – die Suche bleibt nutzbar.
 */
export function hybridScore(params: {
  queryVector: number[];
  itemVector: number[] | null | undefined;
  queryText: string;
  itemText: string;
}): number {
  const { queryVector, itemVector, queryText, itemText } = params;
  const semantic =
    itemVector && itemVector.length === queryVector.length
      ? cosineSimilarity(queryVector, itemVector)
      : 0;
  const lexical = lexicalOverlap(queryText, itemText);
  return 0.75 * semantic + 0.25 * lexical;
}
