// src/lib/agent-management/task-families.ts
import type { TaskFamily } from "../shared-types/task-family";

export const RESEARCHER_FAMILIES: TaskFamily[] = [
  {
    id: "competitor_research",
    name: "Competitor Research",
    description: "Track competitors — pricing, features, positioning, market moves",
    interviewQuestions: [
      "Who are the main competitors you want to track?",
      "What do you typically watch for — pricing changes, feature launches, positioning shifts, or something else?",
      "How often do you need this research updated?",
      "What format works best for the output — summary briefs, comparison tables, or something else?",
    ],
    defaultToolConfig: {
      searchType: "auto",
      category: "company",
    },
  },
  {
    id: "academic_research",
    name: "Academic & Scientific Research",
    description: "Find and synthesize academic papers, studies, and scientific sources",
    interviewQuestions: [
      "What field or topic area will you usually research?",
      "Do you need peer-reviewed sources only, or are preprints and working papers fine too?",
      "What does a good research summary look like for you — bullet points, annotated bibliography, narrative synthesis?",
      "Any specific journals, databases, or sources you trust most?",
    ],
    defaultToolConfig: {
      searchType: "deep",
      category: "research_paper",
    },
  },
  {
    id: "market_research",
    name: "Market Research & Trends",
    description: "Scan markets, industries, and trends for opportunities and shifts",
    interviewQuestions: [
      "What industry or market are you focused on?",
      "Are you looking for broad trend analysis or specific data points (market size, growth rates, etc.)?",
      "How current does the information need to be — real-time news or quarterly analysis?",
      "What's a typical deliverable — trend report, market brief, data summary?",
    ],
    defaultToolConfig: {
      searchType: "auto",
      category: "news",
    },
  },
  {
    id: "fact_checking",
    name: "Fact-Checking & Verification",
    description: "Verify claims, check sources, and ensure accuracy",
    interviewQuestions: [
      "What kind of content do you typically need fact-checked — articles, reports, presentations?",
      "How should issues be flagged — inline annotations, separate report, or both?",
      "Do you need source links for every claim, or just the disputed ones?",
    ],
    defaultToolConfig: {
      searchType: "auto",
    },
  },
  {
    id: "general_research",
    name: "General Research",
    description: "Flexible research for any topic — the all-purpose investigator",
    interviewQuestions: [
      "What kinds of topics will you usually ask this agent to research?",
      "Do you prefer deep dives or quick overviews?",
      "What does a good research deliverable look like for you?",
    ],
    defaultToolConfig: {
      searchType: "auto",
    },
  },
];

export const WRITER_FAMILIES: TaskFamily[] = [
  {
    id: "blog_content",
    name: "Blog & Article Writing",
    description: "Draft blog posts, articles, and long-form content",
    interviewQuestions: [
      "What topics do you usually write about?",
      "What's your preferred tone — conversational, authoritative, educational?",
      "What length do you typically aim for — short posts (500 words) or long-form (1500+)?",
      "Any examples of writing you admire or want to emulate?",
    ],
  },
  {
    id: "social_media",
    name: "Social Media & LinkedIn",
    description: "Write LinkedIn posts, tweets, social updates",
    interviewQuestions: [
      "Which platforms do you post on most?",
      "What's your goal with social content — thought leadership, engagement, brand awareness?",
      "Do you prefer short punchy posts or longer storytelling formats?",
      "Any topics you always want to cover or always want to avoid?",
    ],
  },
  {
    id: "email_comms",
    name: "Emails & Professional Communication",
    description: "Draft emails, client communications, and professional messages",
    interviewQuestions: [
      "Who do you typically write to — clients, colleagues, executives?",
      "What tone fits your audience — formal, friendly, direct?",
      "Are there any recurring email types (follow-ups, proposals, status updates)?",
      "What's an example of a bad email in your world — what should this agent avoid?",
    ],
  },
  {
    id: "copywriting",
    name: "Landing Pages & Marketing Copy",
    description: "Write landing page copy, ads, taglines, and marketing material",
    interviewQuestions: [
      "What are you typically promoting — a product, service, or brand?",
      "Who is your target audience?",
      "What action do you want readers to take?",
      "Any brand voice guidelines or words to always use/avoid?",
    ],
  },
  {
    id: "general_writing",
    name: "General Writing",
    description: "Flexible writing for any purpose — the all-purpose wordsmith",
    interviewQuestions: [
      "What kinds of things will you usually ask this agent to write?",
      "How do you like things structured — bullet points, paragraphs, headers?",
      "What should excellent output look like?",
    ],
  },
];

export const ANALYST_FAMILIES: TaskFamily[] = [
  {
    id: "data_analysis",
    name: "Data Analysis & Insights",
    description: "Analyze data, find patterns, and report insights",
    interviewQuestions: [
      "What kind of data do you typically work with?",
      "What format does your data usually come in — spreadsheets, reports, raw numbers?",
      "What are you usually looking for — trends, outliers, comparisons?",
      "How should findings be presented — charts described, tables, narrative summaries?",
    ],
  },
  {
    id: "business_analysis",
    name: "Business & Strategy Analysis",
    description: "Evaluate business decisions, opportunities, and strategic options",
    interviewQuestions: [
      "What kind of business decisions do you usually need analyzed?",
      "Do you prefer frameworks (SWOT, cost-benefit) or freeform analysis?",
      "What does a good analysis deliverable look like for you?",
    ],
  },
  {
    id: "general_analysis",
    name: "General Analysis",
    description: "Flexible analysis for any domain",
    interviewQuestions: [
      "What kinds of things will you usually need analyzed?",
      "Do you prefer structured frameworks or open-ended exploration?",
      "What does a useful analysis look like for you?",
    ],
  },
];

export const STRATEGIST_FAMILIES: TaskFamily[] = [
  {
    id: "project_planning",
    name: "Project Planning",
    description: "Create project plans, timelines, and roadmaps",
    interviewQuestions: [
      "What kinds of projects do you typically plan?",
      "What planning format works best — timelines, task lists, gantt-style breakdowns?",
      "What level of detail do you need — high-level milestones or detailed task breakdowns?",
    ],
  },
  {
    id: "general_strategy",
    name: "General Strategy",
    description: "Flexible strategic thinking for any domain",
    interviewQuestions: [
      "What kinds of strategic questions will you bring to this agent?",
      "Do you prefer actionable next steps or exploratory analysis?",
      "What does useful strategic output look like for you?",
    ],
  },
];

/** All task families indexed by archetype ID */
export const TASK_FAMILIES: Record<string, TaskFamily[]> = {
  researcher: RESEARCHER_FAMILIES,
  writer: WRITER_FAMILIES,
  analyst: ANALYST_FAMILIES,
  strategist: STRATEGIST_FAMILIES,
};

export function getTaskFamiliesForArchetype(archetypeId: string): TaskFamily[] {
  return TASK_FAMILIES[archetypeId] ?? [];
}

export function getTaskFamily(archetypeId: string, familyId: string): TaskFamily | undefined {
  return TASK_FAMILIES[archetypeId]?.find((f) => f.id === familyId);
}
