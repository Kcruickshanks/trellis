// src/lib/tools/__tests__/tools.test.ts
import { describe, it, expect } from "vitest";
import { createToolsModule } from "../index";
import type { AgentToolConfig } from "../types";

describe("tools module", () => {
  const tools = createToolsModule();

  describe("resolveToolsForAgent", () => {
    it("gives all agents web search and web fetch by default", () => {
      const result = tools.resolveToolsForAgent("writer");
      const toolNames = result.tools.map((t) => ("name" in t ? t.name : ""));
      expect(toolNames).toContain("web_search");
      expect(toolNames).toContain("web_fetch");
      expect(result.executor).toBeUndefined();
    });

    it("gives researcher agents Exa in addition to web tools", () => {
      const result = tools.resolveToolsForAgent("researcher");
      const toolNames = result.tools.map((t) => ("name" in t ? t.name : ""));
      expect(toolNames).toContain("web_search");
      expect(toolNames).toContain("web_fetch");
      expect(toolNames).toContain("exa_search");
      expect(result.executor).toBeDefined();
    });

    it("respects explicit toolConfig over archetype defaults", () => {
      const config: AgentToolConfig = {
        webSearch: true,
        webFetch: false,
        exa: false,
      };
      const result = tools.resolveToolsForAgent("researcher", config);
      const toolNames = result.tools.map((t) => ("name" in t ? t.name : ""));
      expect(toolNames).toContain("web_search");
      expect(toolNames).not.toContain("web_fetch");
      expect(toolNames).not.toContain("exa_search");
    });

    it("gives team_lead agents web search only (no Exa)", () => {
      const result = tools.resolveToolsForAgent("team_lead");
      const toolNames = result.tools.map((t) => ("name" in t ? t.name : ""));
      expect(toolNames).toContain("web_search");
      expect(toolNames).not.toContain("exa_search");
    });

    it("handles undefined archetype gracefully", () => {
      const result = tools.resolveToolsForAgent(undefined);
      expect(result.tools.length).toBeGreaterThan(0);
    });

    it("sets allowed_callers to direct on web search tools", () => {
      const result = tools.resolveToolsForAgent("researcher");
      const webSearch = result.tools.find((t) => "name" in t && t.name === "web_search");
      expect(webSearch).toBeDefined();
      expect((webSearch as unknown as Record<string, unknown>).allowed_callers).toEqual(["direct"]);
    });
  });

  describe("getTaskFamilies", () => {
    it("returns families for researcher archetype", () => {
      const families = tools.getTaskFamilies("researcher");
      expect(families.length).toBeGreaterThan(0);
      expect(families.some((f) => f.id === "academic_research")).toBe(true);
      expect(families.some((f) => f.id === "competitor_research")).toBe(true);
    });

    it("returns families for writer archetype", () => {
      const families = tools.getTaskFamilies("writer");
      expect(families.length).toBeGreaterThan(0);
      expect(families.some((f) => f.id === "blog_content")).toBe(true);
    });

    it("returns empty array for archetype without families", () => {
      const families = tools.getTaskFamilies("reviewer");
      expect(families).toEqual([]);
    });
  });

  describe("buildDefaultToolConfig", () => {
    it("enables Exa for researcher with task family config", () => {
      const config = tools.buildDefaultToolConfig("researcher", "academic_research");
      expect(config.exa).toBe(true);
      expect(config.exaConfig?.category).toBe("research_paper");
      expect(config.exaConfig?.searchType).toBe("deep");
    });

    it("disables Exa for non-researcher archetypes", () => {
      const config = tools.buildDefaultToolConfig("writer", "blog_content");
      expect(config.exa).toBe(false);
    });
  });
});
