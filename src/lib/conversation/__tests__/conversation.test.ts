import { describe, it, expect } from "vitest";
import type { ConversationModule } from "../types";

describe("conversation module types", () => {
  it("ConversationModule interface has all required methods", () => {
    const mockModule: ConversationModule = {
      create: async () => ({ id: "conv-1" }),
      get: async () => null,
      list: async () => [],
      listByProject: async () => [],
      getMessages: async () => [],
      addMessage: async () => ({ id: "msg-1" }),
      updateLastAgent: async () => {},
      updateTitle: async () => {},
      updateProjectId: async () => {},
      deleteConversation: async () => {},
    };

    expect(mockModule).toBeDefined();
    expect(typeof mockModule.create).toBe("function");
    expect(typeof mockModule.get).toBe("function");
    expect(typeof mockModule.list).toBe("function");
    expect(typeof mockModule.getMessages).toBe("function");
    expect(typeof mockModule.addMessage).toBe("function");
    expect(typeof mockModule.updateLastAgent).toBe("function");
    expect(typeof mockModule.updateTitle).toBe("function");
    expect(typeof mockModule.deleteConversation).toBe("function");
  });
});
