# Phase 9b + 9c Design Spec: Projects, Sidebar, and UI Polish

## Context

Trellis has completed Phases 1-9a (auth, chat, orchestrator, agents, memory, interviews, trading cards). The app works end-to-end but lacks organizational structure and visual polish for beta testers.

**Problem**: Users accumulate conversations with no way to organize them. Navigation is inconsistent across pages (each builds its own header). Error handling is fragile (no boundaries, no toasts). The app feels like separate pages rather than a cohesive workspace.

**Solution**: Two phases before beta launch:
- **Phase 9b** — Projects system + sidebar navigation (structural change)
- **Phase 9c** — UI polish: toasts, error boundaries, loading skeletons, design consistency

**Target**: 5-15 desktop-only beta testers. No mobile responsive work.

---

## Phase 9b: Projects + Sidebar

### 1. Projects System

#### What is a Project?

A project is a **topic or endeavor** that groups conversations, memories, and context. Consumer-oriented examples: "My Blog", "Home Renovation", "Learning Spanish", "Side Project".

The **team is shared** across all projects (agents are global). The **context is scoped** — each project has its own conversations and memory context.

#### Data Model

The `projects` table already exists (`supabase/migrations/20260404_001_create_projects.sql`):
```sql
CREATE TABLE projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);
```

`conversations.project_id`, `memories.project_id`, and `sessions.project_id` columns exist in migration files (`20260404_003`, `20260404_004`). The TypeScript interfaces (`Memory.projectId`, `Session.projectId`) already include project references. **Implementation note**: verify these migrations have been applied to the live Supabase instance before building on them. If not applied, run them first.

**New migration needed**: Add an `updated_at` column to `projects` and a default sort order.

#### Project Module

New module: `src/lib/project/index.ts` — `createProjectModule(db: Database)`

Interface:
- `createProject(userId: string, name: string, description?: string): Promise<Project>`
- `getProjects(userId: string): Promise<Project[]>`
- `getProject(projectId: string): Promise<Project | null>`
- `updateProject(projectId: string, updates: { name?: string; description?: string }): Promise<Project>`
- `deleteProject(userId: string, projectId: string): Promise<void>`
- `getOrCreateDefaultProject(userId: string): Promise<Project>` — returns the user's default "General" project, creating it if needed

Register in `src/lib/modules.ts` as `projectModule`.

#### Default Project

Every user gets a "General" project auto-created on first login (via `getOrCreateDefaultProject`). Existing conversations without a `project_id` are implicitly in "General". No user is ever project-less.

#### Conversation Assignment

- New conversations inherit the currently-selected project from the frontend
- `POST /api/conversations` accepts an optional `projectId` parameter
- Moving a conversation: `PATCH /api/conversations/[id]` with `{ projectId: newId }`
- Deleting a project moves its conversations to "General" (not deleted)

#### Memory Scoping (Soft)

Memories are tagged with `project_id` when created. Retrieval uses soft scoping:

- Primary: memories from the current project (weighted higher)
- Secondary: cross-project memories above a relevance threshold
- Implementation: modify `hybrid_memory_search` SQL function to accept `project_id` parameter, boost project-matching memories in the RRF scoring
- The `RetrievalOptions` type in `src/lib/memory/types.ts` gets a new `projectId?: string` field
- The orchestrator passes the active project ID through to memory retrieval

No hard walls. The agent surfaces cross-project memories naturally when relevant. If the user asks "remember that thing from my blog project?" the search runs globally.

#### API Routes

- `GET /api/projects` — list user's projects
- `POST /api/projects` — create project
- `PATCH /api/projects/[id]` — rename/update
- `DELETE /api/projects/[id]` — delete (conversations move to General)

---

### 2. Sidebar Component

#### Layout Architecture

```
Authenticated pages (/chat, /team):
┌──────────┬──────────────────────────────────────┐
│ Sidebar  │  Page Content                        │
│ 220px    │  (fills remaining width)             │
│ or 56px  │                                      │
└──────────┴──────────────────────────────────────┘

Exceptions (no sidebar):
- /interview → full-screen takeover (60/40 split)
- /login → public, no sidebar
- / → landing page, no sidebar
```

New component: `src/components/sidebar/Sidebar.tsx`
New layout wrapper: `src/components/sidebar/SidebarLayout.tsx`

#### Sidebar Structure (Expanded — 220px)

From top to bottom:
1. **Header**: Trellis logo (🌿 + wordmark) + collapse button (‹‹)
2. **Project Switcher**: Dropdown showing current project name. Click opens list of all projects + "New Project" option.
3. **Chats Section** (collapsible):
   - Section header: "CHATS" label + "+" new chat button
   - List: 5 most recent conversations for the current project
   - Active conversation: forest green (#1B4332) background, white text
   - Inactive: plain text, hover background
   - "View all (N)" link at bottom when >5 conversations — expands the section to show the full scrollable list inline (no separate page)
4. **Team Section** (collapsible):
   - Section header: "TEAM" label + "+" add teammate button
   - List: all agents with emoji avatar (archetype color circle), name, role
   - "View full team →" link navigates to `/team` page
5. **Spacer** (flex: 1)
6. **User Area**: Initials avatar (sage green circle) + name + "Sign out" link. Separated by top border.

#### Sidebar Structure (Collapsed — 56px)

Icon rail with tooltips on hover:
- 🌿 logo
- Expand button (››)
- 📁 project indicator
- 💬 chat (active state = forest green background)
- 👥 team
- ➕ add teammate
- Spacer
- User initials avatar

#### Visual Design

- Background: `#FFFBF5` (elevated surface) — warm cream, not dark
- Border: right border `#E8E4DF`
- Section headers: 10px uppercase, `#7D7168` (secondary text), `letter-spacing: 0.08em`
- Active item: `#1B4332` background, white text, `border-radius: 6px`
- Hover: `#F5F0E8` background
- Animation: 300ms ease collapse/expand (matches `--duration-element`)

#### State Management

- Sidebar expanded/collapsed: persisted to `localStorage`
- Section collapsed state: persisted to `localStorage`
- Active project: Zustand store persisted to localStorage (not URL — project selection should survive navigation between chat/team pages)
- Active conversation: derived from current route `/chat?id=xxx`
- Data fetching: sidebar fetches projects, conversations, and agents on mount. Conversations refetch when active project changes.

#### SidebarLayout Component

`src/components/sidebar/SidebarLayout.tsx` wraps authenticated pages:

```tsx
function SidebarLayout({ children }) {
  // Manages sidebar state, project context, data fetching
  return (
    <div className="flex h-screen">
      <Sidebar />
      <main className="flex-1 min-w-0">{children}</main>
    </div>
  );
}
```

Applied in a layout file for authenticated routes. Interview page opts out.

---

### 3. Navigation Changes

#### Pages That Change

**Chat (`/chat`)**:
- Remove: entire header (logo, ConversationSwitcher, nav buttons, sign-out)
- Chat area fills the full width of the main content area
- Conversation switching handled by sidebar clicks
- URL updates to `/chat?id=xxx` when switching conversations

**Team (`/team`)**:
- Remove: header with "← Back to Chat" and "+ Add Teammate"
- Trading card grid fills the main content area
- Navigation back to chat happens via sidebar
- Agent detail panel still slides in from the right (within main content area)

**Interview (`/interview`)**:
- No sidebar — full-screen takeover as it is today
- Back button returns to `/chat` (which has the sidebar)
- No layout changes needed to the interview itself

#### Components Affected

| Component | Change |
|-----------|--------|
| `src/app/chat/page.tsx` | Remove header JSX, remove ConversationSwitcher import |
| `src/app/team/page.tsx` | Remove header JSX |
| `src/components/chat/ConversationSwitcher.tsx` | Retire — functionality moves to sidebar (new chat, conversation list, delete via right-click/hover) |
| `src/components/chat/ChatPanel.tsx` | No changes (receives `conversationId` as before) |
| `src/app/layout.tsx` | May need conditional sidebar layout wrapping |

#### New Components

| Component | Purpose |
|-----------|---------|
| `src/components/sidebar/Sidebar.tsx` | Main sidebar component |
| `src/components/sidebar/SidebarLayout.tsx` | Layout wrapper for authenticated pages |
| `src/components/sidebar/ProjectSwitcher.tsx` | Project dropdown in sidebar |
| `src/components/sidebar/ConversationList.tsx` | Conversation list in sidebar |
| `src/components/sidebar/TeamList.tsx` | Agent list in sidebar |
| `src/components/sidebar/UserArea.tsx` | User info + sign out at bottom |

---

### 4. Frontend State (Zustand)

New store for sidebar/project state — `src/stores/workspace-store.ts`:

```typescript
interface WorkspaceState {
  activeProjectId: string | null;
  sidebarExpanded: boolean;
  sidebarSections: { chats: boolean; team: boolean }; // collapsed states
  setActiveProject: (id: string) => void;
  toggleSidebar: () => void;
  toggleSection: (section: 'chats' | 'team') => void;
}
```

Persisted to localStorage via Zustand `persist` middleware.

---

## Phase 9c: UI Polish

### 1. Toast Notification System

**Library**: `sonner` — lightweight, composable, easy to style.

**Installation**: Add to `package.json`, create a `<Toaster />` in root layout.

**Styling**: Override sonner's default styles with Greenhouse Minimal tokens:
- Success: sage green (#A3B18A) accent
- Error: terracotta (#C45D3E) accent
- Info: forest green (#1B4332) accent
- Background: elevated surface (#FFFBF5)
- Text: primary (#2D2D2D)
- Border-radius: `--radius-lg` (10px)

**Usage locations**:
- Conversation deleted → success toast
- Memory saved → success toast
- Agent created (after interview) → success toast
- Project created/renamed/deleted → success toast
- Network error → error toast
- API overload (Haiku fallback active) → info toast
- Conversation moved to different project → success toast

### 2. Error Boundaries

Add `error.tsx` files to:
- `src/app/chat/error.tsx`
- `src/app/team/error.tsx`
- `src/app/interview/error.tsx`

**Design**: Centered layout with:
- Trellis leaf icon (🌿)
- "Something went wrong" heading (Fraunces)
- Friendly description (DM Sans, secondary color)
- "Try again" button (primary, forest green)
- Styled in Greenhouse Minimal — warm cream background, not a scary red page

### 3. Loading Skeletons

**New component**: `src/components/ui/Skeleton.tsx` — pulsing placeholder shapes.

**Applied to**:
- **Chat**: Message bubble-shaped skeletons while loading conversation history
- **Team**: Card-shaped skeletons matching AgentCard dimensions (220px width)
- **Sidebar**: Conversation list and team list skeleton placeholders
- **Team detail panel**: Skeleton for the slide-in panel content

**Style**: `bg-bg-surface` pulsing to `bg-border-subtle`, matching Greenhouse aesthetic. Uses `animate-pulse` from Tailwind.

### 4. Design Consistency Fixes

**Input focus rings** — standardize to `focus:ring-2 focus:ring-accent-primary/20 focus:border-accent-primary/40`:
- `src/components/chat/MessageInput.tsx` (currently `/20` — correct)
- `src/app/login/page.tsx` (currently `/30` — change to `/20`)
- `src/components/interview/InterviewChat.tsx` (currently no ring, just border — add ring)

**Hardcoded colors** — replace with design tokens:
- `bg-white` → `bg-bg-elevated` in interview input
- `bg-[#2D2D2D]` → `bg-text-primary` in code blocks (MessageBubble)
- `text-[#FAF6F1]` → `bg-bg-primary` in code blocks
- `bg-[#A3B18A]/20` → `bg-accent-soft/20` in memory badges

**Button focus states** — add `focus-visible:ring-2 focus-visible:ring-accent-primary/20` to all interactive buttons across the app.

### 5. Accessibility Quick Wins

- ARIA labels on: sidebar collapse button, section toggle buttons, delete conversation buttons, project switcher
- `role="navigation"` on sidebar
- `aria-current="page"` on active sidebar items
- Visible focus rings via `focus-visible:` (keyboard only, not mouse clicks)

### 6. Page Transitions (Light)

Subtle content fade-in when navigating between views within the sidebar layout:
- 300ms opacity transition on the main content area
- Prevents hard visual cuts when switching between chat and team
- Uses CSS transition, not Framer Motion (simpler, no layout animation needed)

---

## What This Doesn't Include

- Mobile responsive design (desktop only for beta)
- Dark mode
- Project-specific agents (future — data model will support it via optional `agents.project_id`)
- Project sharing or collaboration
- Project archiving
- Conversation search
- Google OAuth (deferred until GCP credentials ready)
- Forgot password flow

---

## Key Files

### Existing (to modify)
- `src/lib/modules.ts` — add projectModule
- `src/lib/memory/types.ts` — add `projectId` to `RetrievalOptions`
- `src/lib/memory/index.ts` — pass projectId to retrieval, boost project matches
- `src/app/chat/page.tsx` — remove header, use SidebarLayout
- `src/app/team/page.tsx` — remove header, use SidebarLayout
- `src/app/layout.tsx` — integrate SidebarLayout for authenticated routes
- `src/app/login/page.tsx` — fix focus ring opacity
- `src/components/chat/MessageInput.tsx` — (already correct)
- `src/components/interview/InterviewChat.tsx` — add focus ring, fix bg color
- `src/components/chat/MessageBubble.tsx` — replace hardcoded hex values

### New (to create)
- `src/lib/project/index.ts` — project module factory
- `src/lib/project/types.ts` — Project, ProjectModule interfaces
- `src/components/sidebar/Sidebar.tsx` — main sidebar
- `src/components/sidebar/SidebarLayout.tsx` — layout wrapper
- `src/components/sidebar/ProjectSwitcher.tsx` — project dropdown
- `src/components/sidebar/ConversationList.tsx` — conversation list
- `src/components/sidebar/TeamList.tsx` — agent list
- `src/components/sidebar/UserArea.tsx` — user info area
- `src/stores/workspace-store.ts` — Zustand store for sidebar/project state
- `src/app/api/projects/route.ts` — project list + create
- `src/app/api/projects/[id]/route.ts` — project update + delete
- `src/app/chat/error.tsx` — error boundary
- `src/app/team/error.tsx` — error boundary
- `src/app/interview/error.tsx` — error boundary
- `src/components/ui/Skeleton.tsx` — loading skeleton component
- `supabase/migrations/[next]_add_projects_updated_at.sql` — add updated_at to projects

### Retired
- `src/components/chat/ConversationSwitcher.tsx` — replaced by sidebar

---

## Verification

### Phase 9b
1. **Projects**: Create a project, rename it, delete it (conversations move to General). Switch between projects and verify conversation filtering.
2. **Sidebar**: Expand/collapse sidebar, verify state persists on refresh. Collapse/expand sections independently.
3. **Navigation**: Click conversations in sidebar to switch chat. Click team agents. Click "+ Add Teammate" and verify interview full-screen takeover. Verify back button returns to sidebar layout.
4. **Memory scoping**: Create memories in one project. Switch to another project. Verify memories are project-scoped but cross-project search works when relevant.
5. **Default project**: New user gets "General" project automatically. Existing conversations have a project.

### Phase 9c
1. **Toasts**: Delete a conversation → success toast. Trigger a network error → error toast. Create an agent → success toast.
2. **Error boundaries**: Intentionally break a component render → friendly error page with retry.
3. **Skeletons**: Slow network or fresh load → skeleton shapes appear before content.
4. **Design consistency**: Tab through all inputs → consistent focus ring. Inspect code blocks → token colors, not hex.
5. **Accessibility**: Keyboard-navigate the entire sidebar. Verify ARIA labels with browser dev tools.
