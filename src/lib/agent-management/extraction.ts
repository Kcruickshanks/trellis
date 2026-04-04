export interface Extraction {
  field: string;
  value: unknown;
}

export interface ParseResult {
  text: string;
  extractions: Extraction[];
}

export interface AgentStructure {
  triggerPhrases: string[];
  steps: string;
  outputExample: string;
  inputExamples: string[];
  gotchas: string;
  contextRequirements: string[];
}

export function validateAgentStructure(value: unknown): AgentStructure | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  return {
    triggerPhrases: Array.isArray(v.triggerPhrases) ? v.triggerPhrases.filter((x): x is string => typeof x === 'string') : [],
    steps: typeof v.steps === 'string' ? v.steps : '',
    outputExample: typeof v.outputExample === 'string' ? v.outputExample : '',
    inputExamples: Array.isArray(v.inputExamples) ? v.inputExamples.filter((x): x is string => typeof x === 'string') : [],
    gotchas: typeof v.gotchas === 'string' ? v.gotchas : '',
    contextRequirements: Array.isArray(v.contextRequirements) ? v.contextRequirements.filter((x): x is string => typeof x === 'string') : [],
  };
}

const EXTRACT_PATTERN = /\[EXTRACT:\s*(\{[\s\S]*?\})\]/g;

export function parseExtractions(input: string): ParseResult {
  const extractions: Extraction[] = [];
  const text = input.replace(EXTRACT_PATTERN, (_match, jsonStr: string) => {
    try {
      // Escape literal control characters inside JSON string values
      // (LLM emits multiline text with real newlines, but JSON requires \n escapes)
      const escaped = jsonStr.replace(/"(?:[^"\\]|\\.)*"/g, (match) =>
        match.replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t"),
      );
      const parsed = JSON.parse(escaped);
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
