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

describe("user module — execution preference", () => {
  function createMockDbForGet(returned: unknown) {
    const maybeSingle = vi.fn().mockResolvedValue({ data: { execution_preference: returned }, error: null });
    const eq = vi.fn().mockReturnValue({ maybeSingle });
    const select = vi.fn().mockReturnValue({ eq });
    const from = vi.fn().mockReturnValue({ select });
    return { db: { from } as unknown as Database, select, eq };
  }

  function createMockDbForSet(error: { message: string } | null = null) {
    const eq = vi.fn().mockResolvedValue({ error });
    const update = vi.fn().mockReturnValue({ eq });
    const from = vi.fn().mockReturnValue({ update });
    return { db: { from } as unknown as Database, update, eq };
  }

  it("setExecutionPreference accepts 'auto' and writes to the column", async () => {
    const { db, update } = createMockDbForSet();
    const userModule = createUserModule(db);
    await userModule.setExecutionPreference("user-1", "auto");
    expect(update).toHaveBeenCalledWith({ execution_preference: "auto" });
  });

  it("setExecutionPreference accepts 'interactive' and writes to the column", async () => {
    const { db, update } = createMockDbForSet();
    const userModule = createUserModule(db);
    await userModule.setExecutionPreference("user-1", "interactive");
    expect(update).toHaveBeenCalledWith({ execution_preference: "interactive" });
  });

  it("setExecutionPreference rejects values outside the enum", async () => {
    const { db } = createMockDbForSet();
    const userModule = createUserModule(db);
    await expect(
      userModule.setExecutionPreference("user-1", "brainstorm" as never),
    ).rejects.toThrow(/Invalid execution preference/);
  });

  it("setExecutionPreference surfaces DB errors", async () => {
    const { db } = createMockDbForSet({ message: "constraint violation" });
    const userModule = createUserModule(db);
    await expect(userModule.setExecutionPreference("user-1", "auto")).rejects.toThrow(
      /Failed to set execution preference: constraint violation/,
    );
  });

  it("getExecutionPreference returns 'auto' when stored", async () => {
    const { db } = createMockDbForGet("auto");
    const userModule = createUserModule(db);
    expect(await userModule.getExecutionPreference("user-1")).toBe("auto");
  });

  it("getExecutionPreference returns 'interactive' when stored", async () => {
    const { db } = createMockDbForGet("interactive");
    const userModule = createUserModule(db);
    expect(await userModule.getExecutionPreference("user-1")).toBe("interactive");
  });

  it("getExecutionPreference returns null when column is null", async () => {
    const { db } = createMockDbForGet(null);
    const userModule = createUserModule(db);
    expect(await userModule.getExecutionPreference("user-1")).toBeNull();
  });

  it("getExecutionPreference returns null on unexpected legacy values", async () => {
    const { db } = createMockDbForGet("brainstorm");
    const userModule = createUserModule(db);
    expect(await userModule.getExecutionPreference("user-1")).toBeNull();
  });
});
