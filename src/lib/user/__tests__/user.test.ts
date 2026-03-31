import { describe, it, expect, vi } from "vitest";
import { createUserModule } from "../index";
import type { Database } from "../../db";

/** Mock db where the user already exists */
function createMockDbWithExistingUser() {
  const from = vi.fn().mockReturnValue({
    select: vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        maybeSingle: vi.fn().mockResolvedValue({ data: { id: "user-uuid-existing" }, error: null }),
      }),
    }),
    insert: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({ data: { id: "user-uuid-new" }, error: null }),
      }),
    }),
  });
  return { from } as unknown as Database;
}

/** Mock db where no user exists yet — insert creates one */
function createMockDbWithNoUser() {
  const from = vi.fn().mockReturnValue({
    select: vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      }),
    }),
    insert: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({ data: { id: "user-uuid-new" }, error: null }),
      }),
    }),
  });
  return { from } as unknown as Database;
}

describe("user module — ensureUser", () => {
  it("returns existing user id when user already exists", async () => {
    const db = createMockDbWithExistingUser();
    const userModule = createUserModule(db);
    const result = await userModule.ensureUser("anon-existing");
    expect(result).toEqual({ id: "user-uuid-existing" });
  });

  it("creates and returns new user id when user does not exist", async () => {
    const db = createMockDbWithNoUser();
    const userModule = createUserModule(db);
    const result = await userModule.ensureUser("anon-new");
    expect(result).toEqual({ id: "user-uuid-new" });
  });
});
