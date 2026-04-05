/**
 * Validates and normalizes the agentStructure field extracted during the interview.
 * The [EXTRACT] regex parser has been removed — extractions now use the extract_data tool
 * (Anthropic tool use), which guarantees valid JSON from the API.
 */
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
