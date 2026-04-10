/** Task family within an archetype (e.g., Researcher -> "competitor_research") */
export interface TaskFamily {
  id: string;
  name: string;
  description: string;
  /** Questions specific to this task family (asked during interview) */
  interviewQuestions: string[];
  /** Default Exa/tool configuration for this task family */
  defaultToolConfig?: Record<string, unknown>;
}
