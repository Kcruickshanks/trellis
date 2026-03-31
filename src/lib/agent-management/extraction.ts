export interface Extraction {
  field: string;
  value: unknown;
}

export interface ParseResult {
  text: string;
  extractions: Extraction[];
}

const EXTRACT_PATTERN = /\[EXTRACT:\s*(\{[\s\S]*?\})\]/g;

export function parseExtractions(input: string): ParseResult {
  const extractions: Extraction[] = [];
  const text = input.replace(EXTRACT_PATTERN, (_match, jsonStr: string) => {
    try {
      const parsed = JSON.parse(jsonStr);
      if (parsed.field !== undefined && parsed.value !== undefined) {
        extractions.push({ field: parsed.field, value: parsed.value });
      }
    } catch {
      // Malformed JSON — skip this marker
    }
    return "";
  });

  return { text, extractions };
}
