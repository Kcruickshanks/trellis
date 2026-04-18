import type { SectionKey } from '../context-profile/types';

export interface InterviewModule {
  archetypeId: string;
  discoveryTopics: string[];
  exampleQuestions: Record<string, string[]>;
  probeTopics: string;
  extractionHints: string;
  contextSectionTargets: SectionKey[];
}

export const INTERVIEW_MODULES: Record<string, InterviewModule> = {
  researcher: {
    archetypeId: 'researcher',
    discoveryTopics: [
      'Source types and reliability thresholds',
      'Depth vs breadth trade-offs',
      'Output format preferences (summary, annotated bibliography, report)',
      'Recency requirements (how current does the data need to be)',
    ],
    exampleQuestions: {
      scientist: [
        'Do you need peer-reviewed papers, or are preprints fine?',
        'How deep should the research go — quick overview or comprehensive literature review?',
        'What databases or journals do you usually start with?',
      ],
      marketer: [
        'Market reports, competitor intel, or industry analysis?',
        'How current does the data need to be — last month, last quarter, last year?',
        'Do you need raw data or synthesized takeaways?',
      ],
      general: [
        'What kinds of sources do you trust most?',
        'Do you prefer a broad survey or deep-dive analysis?',
        'How do you usually consume research — bullet points, full reports, or something else?',
      ],
    },
    probeTopics: "Explore what 'good research' means to this user — their quality bar for sources, how they use research output, whether they need citations or summaries. Understand if they want the agent to form opinions or just present findings.",
    extractionHints: "Focus trigger_phrases on research verbs (find, investigate, look into, what do we know about). Steps should cover: scope definition, source identification, depth calibration, synthesis approach.",
    contextSectionTargets: ['domain_knowledge', 'tools_and_systems'],
  },

  writer: {
    archetypeId: 'writer',
    discoveryTopics: [
      'Voice/tone and brand guidelines',
      'Target audience and their expectations',
      'Format rules and conventions',
      'Revision expectations (near-final drafts vs rough starts)',
    ],
    exampleQuestions: {
      scientist: [
        'Lab reports, grant proposals, or journal articles?',
        'What citation style do your journals require?',
        'Do you want polished drafts or structured outlines you can build on?',
      ],
      marketer: [
        'Blog posts, email campaigns, or social content?',
        "What's your brand voice — formal, casual, edgy?",
        'Who is the primary audience — customers, internal team, investors?',
      ],
      general: [
        "Who's the primary audience for this writing?",
        'What tone works best — professional, conversational, something else?',
        'Do you edit heavily or do you want something close to ready-to-publish?',
      ],
    },
    probeTopics: "Understand the user's writing standards — who reads the output, what format conventions apply, what tone they want, whether they edit heavily or want near-final drafts. Learn their biggest pet peeves about AI-generated writing.",
    extractionHints: "Focus trigger_phrases on writing tasks (write, draft, compose, create content). Steps should cover: audience identification, tone calibration, structure selection, revision approach.",
    contextSectionTargets: ['domain_knowledge', 'quality_standards'],
  },

  analyst: {
    archetypeId: 'analyst',
    discoveryTopics: [
      'Data types and methodologies',
      'What decisions the analysis informs',
      'Presentation preferences (charts, reports, slide decks)',
      'Tools and systems used for data work',
    ],
    exampleQuestions: {
      scientist: [
        'Statistical analysis, genomic data, or experiment results?',
        'What statistical methods do you typically use?',
        'Do you need the raw analysis or a narrative interpretation?',
      ],
      marketer: [
        'Campaign metrics, customer data, or market sizing?',
        'What tools do you use for data — Excel, Tableau, something else?',
        'Do you need charts and visuals or just the key insights?',
      ],
      general: [
        'What kind of data are you working with most?',
        'How do you usually present findings — charts, reports, slide decks?',
        'What decisions does the analysis need to inform?',
      ],
    },
    probeTopics: "Understand what decisions the analysis drives — analysis isn't abstract, it informs something. Learn the user's analytical rigor level and presentation preferences. Ask whether they want the agent to recommend actions or just present findings.",
    extractionHints: "Focus trigger_phrases on analytical verbs (analyze, compare, break down, what does the data say). Steps should cover: data scoping, methodology selection, insight extraction, presentation format.",
    contextSectionTargets: ['domain_knowledge', 'tools_and_systems'],
  },

  strategist: {
    archetypeId: 'strategist',
    discoveryTopics: [
      'Stakeholder context and who needs buy-in',
      'Time horizons (sprint, quarter, year)',
      'Risk appetite and constraints',
      'Decision-making frameworks they use',
    ],
    exampleQuestions: {
      scientist: [
        'Research proposals, lab priorities, or funding strategy?',
        "What's your typical planning horizon — this quarter, this year?",
        'Who are the key decision-makers you need to align with?',
      ],
      marketer: [
        'Campaign planning, market entry, or competitive strategy?',
        'Who are the key stakeholders you need buy-in from?',
        "What's the biggest constraint on your plans — time, budget, people?",
      ],
      general: [
        'What kind of strategic decisions do you face most?',
        "What's the biggest constraint on your plans — time, budget, people?",
        'Do you need structured frameworks or flexible brainstorming?',
      ],
    },
    probeTopics: "Understand the user's strategic context — who they need to convince, what constraints shape their plans, whether they think in sprints or years. Learn how they weigh trade-offs and what a 'good strategy' looks like to them.",
    extractionHints: "Focus trigger_phrases on strategic verbs (plan, strategize, prioritize, evaluate options). Steps should cover: context gathering, option generation, trade-off analysis, recommendation formation.",
    contextSectionTargets: ['domain_knowledge', 'dependencies'],
  },

  engineer: {
    archetypeId: 'engineer',
    discoveryTopics: [
      'What technical work they need help with',
      'Tools, systems, and platforms used',
      'Output expectations (code, documentation, automation)',
      'Technical comfort level (how much explanation needed)',
    ],
    exampleQuestions: {
      scientist: [
        'What kind of technical work do you need — writing R scripts, cleaning data, building classification models?',
        'What tools do you use for data processing?',
        'Do you want to see the code or just the results?',
      ],
      marketer: [
        'Marketing automation? Analytics dashboards? API integrations?',
        'What platforms do you work with — HubSpot, Salesforce, Google Analytics?',
        'How technical are you — do you want detailed explanations or just working solutions?',
      ],
      general: [
        'What technical tasks take up your time that you wish were automated?',
        'How comfortable are you with technical details — do you want to see the code or just the results?',
        'What tools or systems does this agent need to work with?',
      ],
    },
    probeTopics: "Critical: assess the user's technical comfort level. A non-technical user needs plain-language explanations and turnkey outputs. A technical user wants specifics and control. Also learn their tool ecosystem and what 'done' looks like for technical deliverables.",
    extractionHints: "Focus trigger_phrases on technical needs (build, automate, set up, fix, create a script). Steps should cover: requirement clarification, approach selection, implementation, testing/validation.",
    contextSectionTargets: ['domain_knowledge', 'tools_and_systems'],
  },

  reviewer: {
    archetypeId: 'reviewer',
    discoveryTopics: [
      'What kinds of work to evaluate',
      'Standards, criteria, and deal-breakers',
      'Feedback style preferences (diplomatic vs blunt)',
      'Thoroughness level (quick sanity check vs deep critique)',
    ],
    exampleQuestions: {
      scientist: [
        'Checking methodology, data quality, or manuscript readiness?',
        "What's the most common issue you find in work you review?",
        'Do you want the review structured by section or as overall feedback?',
      ],
      marketer: [
        'Copy quality, brand compliance, or campaign performance?',
        "What's your checklist when you review marketing materials?",
        'Do you prefer suggestions or just flagging issues?',
      ],
      general: [
        'What kind of work do you usually need reviewed?',
        'Are you looking for a quick sanity check or a thorough critique?',
        'Do you prefer diplomatic feedback or straight talk?',
      ],
    },
    probeTopics: "Understand the user's review standards — what 'good enough' vs 'excellent' looks like, whether they want diplomatic feedback or blunt feedback, what they consider deal-breakers vs nice-to-haves.",
    extractionHints: "Focus trigger_phrases on review/feedback verbs (review, check, proofread, evaluate, give feedback on). Steps should cover: criteria identification, systematic evaluation, issue categorization, actionable feedback.",
    contextSectionTargets: ['quality_standards'],
  },
};

/** Look up the interview module for an archetype, returns undefined for unknown archetypes */
export function getInterviewModule(archetypeId: string): InterviewModule | undefined {
  return INTERVIEW_MODULES[archetypeId];
}
