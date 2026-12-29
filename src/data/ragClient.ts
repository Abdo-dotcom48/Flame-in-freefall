import type { Investigation, RagCitation, RagQueryResponse, Source } from './types';

const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').trim();
export const API_BASE_URL = RAW_API_BASE.replace(/\/+$/, '');
export const isRagBackendConfigured = Boolean(API_BASE_URL);

const REQUEST_TIMEOUT_MS = 45_000;

interface RawCitation {
  title?: string;
  name?: string;
  url?: string;
  source_id?: string;
  sourceId?: string;
  investigation_id?: string;
  investigationId?: string;
  snippet?: string;
  excerpt?: string;
}

interface RawRagPayload {
  answer?: string;
  response?: string;
  result?: string;
  message?: string;
  citations?: Array<string | RawCitation>;
  sources?: Array<string | RawCitation>;
  note?: string;
}

function normalizeCitations(rawList: Array<string | RawCitation> | undefined): RagCitation[] {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .map((entry): RagCitation | null => {
      if (typeof entry === 'string') {
        const trimmed = entry.trim();
        if (!trimmed) return null;
        const isUrl = /^https?:\/\//i.test(trimmed);
        return { title: trimmed, url: isUrl ? trimmed : undefined };
      }
      if (!entry || typeof entry !== 'object') return null;
      const title = (entry.title ?? entry.name ?? entry.url ?? entry.sourceId ?? entry.source_id ?? 'Referenced source').trim();
      return {
        title,
        url: entry.url,
        sourceId: entry.sourceId ?? entry.source_id,
        investigationId: entry.investigationId ?? entry.investigation_id,
        snippet: entry.snippet ?? entry.excerpt,
      };
    })
    .filter((item): item is RagCitation => Boolean(item));
}

export async function askLiveRagBackend(question: string): Promise<RagQueryResponse> {
  if (!API_BASE_URL) {
    throw new Error('No backend URL is configured (VITE_API_BASE_URL is empty).');
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${API_BASE_URL}/api/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: question }),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Backend responded with status ${response.status}.`);
    }

    const data = (await response.json()) as RawRagPayload;
    const answer = (data.answer ?? data.response ?? data.result ?? data.message ?? '').trim();
    if (!answer) {
      throw new Error('Backend responded without an answer field.');
    }

    return {
      answer,
      citations: normalizeCitations(data.citations ?? data.sources),
      mode: 'live',
      note: data.note,
    };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('The backend timed out. If it runs on a free host that sleeps when idle, try again in a moment.');
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'has', 'her', 'was',
  'one', 'our', 'out', 'day', 'get', 'how', 'man', 'new', 'now', 'old', 'see', 'two',
  'way', 'who', 'did', 'its', 'let', 'put', 'say', 'she', 'too', 'use', 'what', 'when',
  'where', 'why', 'with', 'about', 'does', 'from', 'have', 'into', 'more', 'some', 'that',
  'them', 'then', 'this', 'very', 'which', 'will', 'your', 'they', 'their', 'there', 'these',
]);

/** Local keyword-only fallback used when no live RAG backend URL is configured. */
export function buildDemoRagResponse(
  question: string,
  investigations: Investigation[],
  sources: Source[],
): RagQueryResponse {
  const lower = question.toLowerCase();
  const sourceById = new Map(sources.map((item) => [item.id, item]));

  if (lower.includes('partial gravity') || lower.includes('lunar') || lower.includes('moon') || lower.includes('mars')) {
    const challenge = sourceById.get('challenge-brief');
    return {
      mode: 'demo',
      answer:
        'In the curated reference brief, NASA notes that PSI currently has no direct partial-gravity combustion data. It distinguishes this gap from ACME\'s electric-field experiment, which mimicked partial-gravity effects rather than measuring combustion directly in lunar or Martian gravity.',
      citations: challenge
        ? [{ title: challenge.title, url: challenge.url, sourceId: challenge.id, snippet: 'States the partial-gravity data gap and distinguishes it from ACME electric-field experiments.' }]
        : [],
      note: 'Local demo answer based on curated metadata (no RAG backend connected).',
    };
  }

  const tokens = (lower.match(/[a-z0-9-]+/g) ?? []).filter((word) => word.length > 2 && !STOP_WORDS.has(word));
  const scored = investigations
    .map((item) => {
      const haystack = [
        item.id,
        item.acronym,
        item.name,
        item.family,
        item.topic,
        item.summary,
        item.objective ?? '',
        item.conditions.gravity ?? '',
        item.conditions.oxygen ?? '',
        item.conditions.airflow ?? '',
        item.conditions.material ?? '',
        ...(item.measurements ?? []),
        ...item.platforms,
        ...item.hardware,
        ...item.fuelMaterials,
      ].join(' ').toLowerCase();

      const score = tokens.reduce((sum, token) => {
        if (item.acronym.toLowerCase() === token || item.id.toLowerCase() === token) return sum + 4;
        if (haystack.includes(token)) return sum + 1;
        return sum;
      }, 0);

      return { item, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  if (!scored.length) {
    return {
      mode: 'demo',
      answer:
        'No curated demo record matched those terms. Try asking about a specific experiment (BASS-II, Saffire, SAME, FLEX, ACME, SPICE, SLICE), hardware (MSG, CIR, MDCA, Cygnus), or the partial-gravity data gap. Connect a live RAG backend via VITE_API_BASE_URL for full PSI/NTRS document search.',
      citations: [],
      note: 'Local demo search (no RAG backend connected).',
    };
  }

  const lines = scored.map(({ item }) => {
    const conds = [
      item.conditions.gravity ? `Gravity: ${item.conditions.gravity}` : null,
      item.conditions.oxygen ? `Oxygen: ${item.conditions.oxygen}` : null,
      item.conditions.airflow ? `Airflow: ${item.conditions.airflow}` : null,
      item.conditions.material ? `Fuel/Material: ${item.conditions.material}` : null,
    ].filter(Boolean);
    return `• ${item.acronym} (${item.name}): ${item.summary}${conds.length ? ` Reported conditions — ${conds.join('; ')}.` : ''}`;
  });

  const citations: RagCitation[] = [];
  const seenUrls = new Set<string>();
  for (const { item } of scored) {
    citations.push({
      title: `${item.acronym} — ${item.name}`,
      investigationId: item.id,
      snippet: item.objective ?? item.summary,
    });
    for (const sid of item.sourceIds) {
      const source = sourceById.get(sid);
      if (source && !seenUrls.has(source.url)) {
        seenUrls.add(source.url);
        citations.push({ title: source.title, url: source.url, sourceId: source.id });
      }
    }
  }

  return {
    mode: 'demo',
    answer: `Based on the curated local records (connect the private RAG backend for full PSI/NTRS answers):\n\n${lines.join('\n\n')}`,
    citations: citations.slice(0, 6),
    note: 'Local keyword match over 10 curated demo records (no RAG backend connected).',
  };
}
