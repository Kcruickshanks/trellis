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
      consultant: [
        'What kinds of sources do clients expect — peer-reviewed, industry reports, primary interviews?',
        'Do you need a written literature review, a synthesized memo, or a slide deck with citations?',
        'How current does the research need to be — this quarter, this year, or evergreen?',
      ],
      small_business_owner: [
        "What's driving the research — a new product? a pricing decision? a vendor choice?",
        "Do you want the agent to flag 'you should know this before deciding,' or just gather facts?",
        'How detailed — quick overview you can skim, or the full picture?',
      ],
      executive: [
        'Board-ready synthesis, market scans, or deep-dive analysis?',
        'How much citation detail do you need — headline + source, or full footnotes?',
        'When you ask for research, do you want a decision recommendation, or just the facts to draw your own?',
      ],
      creator: [
        'Are you researching for a specific piece, ongoing topic coverage, or audience trends?',
        'Do you need sources you can link to publicly, or is this for internal context?',
        'How deep — just enough to draft, or comprehensive so you can speak authoritatively?',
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
      consultant: [
        'Client deliverables, proposals, or thought-leadership pieces?',
        'Do clients expect a specific format or template?',
        "Are you writing in your voice, the firm's, or the client's?",
      ],
      small_business_owner: [
        'Website copy, email campaigns, social posts, or one-off announcements?',
        'Do you have a brand voice guide, or should the agent infer from examples?',
        "Who's reading — existing customers, prospects, or both?",
      ],
      executive: [
        'Board memos, investor updates, internal announcements, or something else?',
        'How concise — one-pager, one-paragraph, one-email?',
        'Do you want polished final drafts or frameworks you can personalize?',
      ],
      creator: [
        'Long-form posts, short-form content, or a mix?',
        'What platforms are you writing for — each has different conventions?',
        'Do you want the agent to match your voice or help you develop a new one?',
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
      consultant: [
        'Client data analysis, market sizing, or benchmarking studies?',
        "How technical are clients' stakeholders — full regression output or story-driven charts?",
        'Do you need the analysis + a recommendation, or just the findings?',
      ],
      small_business_owner: [
        'Revenue/margin analysis, customer patterns, or operational metrics?',
        'What tools are you using — spreadsheets, QuickBooks exports, POS data?',
        "Do you want the agent to explain what's happening, or also what to do about it?",
      ],
      executive: [
        'Board metrics, strategic KPIs, or deep-dive investigations?',
        'How much methodology detail — executive-summary or full appendix?',
        "Do you want 'here's what the numbers say' or 'here's my recommendation given the numbers'?",
      ],
      creator: [
        'Audience analytics, content performance, or platform trends?',
        'Which platforms matter most for your analysis?',
        "Are you looking for 'what's working' or 'what to try next'?",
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
      consultant: [
        'Client roadmaps, competitive positioning, or internal firm strategy?',
        'What frameworks do clients expect — SWOT, Jobs-to-be-Done, custom?',
        'Are you presenting the strategy, or helping clients develop their own?',
      ],
      small_business_owner: [
        'Growth planning, operations changes, or big-picture direction?',
        "What's the time horizon — next quarter, next year, longer?",
        'Do you want structured plans with milestones, or more conversational strategy?',
      ],
      executive: [
        'Annual planning, quarterly OKRs, or one-off strategic decisions?',
        "Who's the audience for the output — you, the leadership team, the board?",
        'How much optionality do you want — one recommendation or a decision-tree?',
      ],
      creator: [
        'Content strategy, platform strategy, or monetization planning?',
        "What's your growth or revenue goal driving this?",
        'Are you making big pivots or optimizing what already works?',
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
      consultant: [
        'Client technical work, internal firm automation, or a mix?',
        'What systems do clients typically have — spreadsheets, CRMs, databases, custom apps?',
        'Do you want fully-built tools or guides so clients can configure themselves?',
      ],
      small_business_owner: [
        'Website setup, automation between apps, data cleanup, or something else?',
        'What platforms do you use today — what would you want the agent to connect?',
        'How hands-on do you want to be — prefer click-through guides or turnkey setups?',
      ],
      executive: [
        'Strategic technical initiatives, vendor evaluations, or personal workflow automation?',
        'How technical is your team — do deliverables need to be executive-friendly or engineer-friendly?',
        'Are you scoping projects or assessing proposed architectures?',
      ],
      creator: [
        'Content automation, analytics pipelines, or publishing workflow tools?',
        'What platforms are in your stack — do they have APIs or are they all UI-only?',
        'Do you want the agent to build it, or teach you to build it?',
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
      consultant: [
        'Client deliverables, team-member work, or your own drafts?',
        'Do you review for quality, factual accuracy, or client-voice alignment?',
        'Are you doing quick sanity checks or thorough line-by-line review?',
      ],
      small_business_owner: [
        'Contracts, marketing copy, vendor proposals, or something else?',
        "What's your biggest concern — finding errors, checking fit, or final sign-off?",
        "Do you want actionable 'fix this' or 'here's what's off' feedback?",
      ],
      executive: [
        'Board materials, external communications, team outputs, or contracts?',
        "What's 'done' look like — ready-to-send or good-enough-for-you-to-polish?",
        'Do you want the review in-document or as a separate feedback list?',
      ],
      creator: [
        'Content drafts, brand-voice checks, or platform-fit reviews?',
        'What breaks the deal for you — tone, accuracy, format, something else?',
        'Do you want the agent to edit in place or flag issues for you?',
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
