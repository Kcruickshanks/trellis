import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { userModule, memoryModule } from "@/lib/modules";

const ActionSchema = z.object({
  memoryId: z.string().uuid(),
  action: z.enum(["confirm", "dismiss"]),
});

const DeleteSchema = z.object({
  memoryId: z.string().uuid(),
});

/** GET /api/memories — list user memories (filterable by type, status) */
export async function GET(req: NextRequest) {
  try {
    const anonymousId = req.headers.get("x-anonymous-id");
    if (!anonymousId) {
      return NextResponse.json({ error: "Missing user identity" }, { status: 401 });
    }

    const user = await userModule.ensureUser(anonymousId);
    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type") ?? undefined;
    const status = searchParams.get("status") ?? undefined;

    const memories = await memoryModule.listMemories(user.id, {
      type: type as Parameters<typeof memoryModule.listMemories>[1] extends { type?: infer T } ? T : never,
      status: status as Parameters<typeof memoryModule.listMemories>[1] extends { status?: infer S } ? S : never,
    });

    return NextResponse.json({ memories });
  } catch (error) {
    console.warn('[api] route error:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/** POST /api/memories — confirm or dismiss a pending memory */
export async function POST(req: NextRequest) {
  try {
    const anonymousId = req.headers.get("x-anonymous-id");
    if (!anonymousId) {
      return NextResponse.json({ error: "Missing user identity" }, { status: 401 });
    }

    const parsed = ActionSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    const user = await userModule.ensureUser(anonymousId);
    const { memoryId, action } = parsed.data;

    if (action === "confirm") {
      await memoryModule.confirmMemory(user.id, memoryId);
    } else {
      await memoryModule.dismissMemory(user.id, memoryId);
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.warn('[api] route error:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/** DELETE /api/memories — delete a memory */
export async function DELETE(req: NextRequest) {
  try {
    const anonymousId = req.headers.get("x-anonymous-id");
    if (!anonymousId) {
      return NextResponse.json({ error: "Missing user identity" }, { status: 401 });
    }

    const parsed = DeleteSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    const user = await userModule.ensureUser(anonymousId);
    await memoryModule.deleteMemory(user.id, parsed.data.memoryId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.warn('[api] route error:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
