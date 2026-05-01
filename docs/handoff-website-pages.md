# Handoff: Trellis Website Pages

## Context

Trellis is a no-code platform where non-technical users build AI agent teams that collaborate. Users create named agent "teammates" via a conversational interview, assemble them into teams, and get better output than any single chat model. The app is functionally complete and about to open to 5-15 beta testers.

**Target user:** Non-technical professionals (marketers, small business owners, consultants, creators) who want AI that does multi-step work, not just answers questions.

**Tagline:** "Grow your AI team."

The app itself (behind login) is built and working. What's needed now are the **public-facing website pages** that wrap the app — the pages someone sees BEFORE they sign up.

## What to Build

### 1. Landing Page Update (`src/app/page.tsx`)

The current landing page is minimal — just a centered title, tagline, one paragraph, and a "Get Started" button. It needs to become a proper marketing page that explains what Trellis does and why someone would use it.

**Sections to include (scroll down the page):**
- **Hero**: Big headline + subheadline + CTA. The headline should communicate the value (better AI output through teamwork), not the mechanism (multi-agent orchestration). Think "Your AI team, ready to work" not "Multi-agent LLM orchestration platform."
- **How it works**: 3 steps — (1) Interview your team lead, (2) Add specialist agents, (3) Give them tasks and watch them collaborate. Use icons or simple illustrations (emoji-based is fine for beta).
- **What makes it different**: Key differentiators — visible agent collaboration (not a black box), agents that remember and improve, no code required, feels like managing a team not using a tool.
- **Use cases**: 2-3 examples of what real users would do — "Research + write a blog post", "Analyze data then build a strategy", "Get a draft reviewed and refined". Keep it concrete.
- **CTA section**: Repeat the call to action. "Start building your team" button → /login.
- **Footer**: Links to other pages (Pricing, Blog, Help), copyright, maybe a "Built with ❤️ and Claude" note.

**Important tone:** Warm, approachable, zero jargon. This is for people who DON'T know what "agents" or "LLMs" mean. They just want better AI output. Sell the outcome, not the architecture.

### 2. Pricing Page (`src/app/pricing/page.tsx`)

**NEW PAGE.** Simple, honest pricing page for beta.

**Structure:**
- Header: "Simple, transparent pricing" or similar
- One or two tiers:
  - **Beta (Free)**: Currently free while in beta. Includes everything. Note that it's invite-only during beta.
  - **Future hint**: "We'll introduce paid plans when we launch publicly. Beta testers will get early adopter pricing." Keep it vague but honest.
- FAQ section at the bottom: "Is it really free?" (Yes, during beta), "Will my data be saved?" (Yes, conversations and memories persist), "What AI model does it use?" (Claude by Anthropic), "Do I need technical skills?" (No, it's designed for non-technical users).

### 3. Blog Page (`src/app/blog/page.tsx`)

**NEW PAGE.** Placeholder blog page — no actual posts yet, just the structure.

**Structure:**
- Header: "Blog" with a subline like "Updates, guides, and stories from the Trellis team"
- Empty state: "We're just getting started. Check back soon for our first post." with the Trellis leaf icon.
- The page should look intentional, not broken. A well-designed empty state signals "coming soon" not "forgot to build this."

### 4. Help / Docs Page (`src/app/help/page.tsx`)

**NEW PAGE.** Getting started guide + FAQ for beta testers.

**Structure:**
- Header: "Help & Getting Started"
- **Getting Started section** (step-by-step):
  1. Sign up and confirm your email
  2. Meet your team lead (the first interview)
  3. Add specialist agents (Researcher, Writer, Analyst, etc.)
  4. Start chatting — your team lead coordinates everything
  5. Create projects to organize your work
- **FAQ section:**
  - "What is a team lead?" — Your main AI contact. Routes work to specialists.
  - "What are specialists?" — AI agents with specific skills (research, writing, analysis, etc.)
  - "How do projects work?" — Group conversations by topic. Your team works across all projects.
  - "Does it remember things?" — Yes, your team learns from conversations and builds memory over time.
  - "What if something goes wrong?" — The app is in beta. Reach out to [Kyle's contact method] for help.
- Keep it scannable — accordion or collapsible sections would be nice.

### 5. Additional Pages to Consider

- **About Page (`src/app/about/page.tsx`)**: Optional. A brief page about what Trellis is, the vision, and who built it. Could be a simple page with a paragraph and a photo/avatar. Good for credibility with beta testers.

## Design System: "Greenhouse Minimal"

**CRITICAL: Follow this exactly.** The app has a specific design language. All new pages must match.

### Colors

**App Frame (use these for website pages):**
- Background: `#FAF6F1` (warm cream) — use `bg-bg-primary`
- Surface: `#F5F0E8` (parchment) — use `bg-bg-surface`
- Elevated: `#FFFBF5` (soft white) — use `bg-bg-elevated`
- Primary accent: `#1B4332` (deep forest green) — use `text-accent-primary` or `bg-accent-primary`
- Energy: `#C45D3E` (terracotta) — use for special emphasis only
- Soft: `#A3B18A` (sage) — use for success states, subtle accents
- Warm: `#D4943A` (amber) — use for highlights
- Text primary: `#2D2D2D` (charcoal) — use `text-text-primary`
- Text secondary: `#7D7168` (warm stone) — use `text-text-secondary`
- Border: `#E8E4DF` (warm gray) — use `border-border-subtle`

### Typography

- **Display/Headings**: Fraunces (serif) — `font-[family-name:var(--font-display)]`
- **Body text**: DM Sans (sans-serif) — default `font-sans`
- **DO NOT** use Inter, Roboto, Arial, or system fonts

### Animation

- Micro-interactions: 150ms — `style={{ transitionDuration: "var(--duration-micro)" }}`
- Element transitions: 300ms — `var(--duration-element)`
- **No spring/bounce physics.** Smooth easeOut only.
- **No emoji overload.** Use emoji sparingly and intentionally.

### Layout

- Use Tailwind CSS for all styling
- Generous whitespace — when in doubt, add more space
- Max width containers: `max-w-5xl` for wide content, `max-w-3xl` for reading content
- `px-6` horizontal padding as standard
- Rounded corners: `rounded-xl` or `rounded-2xl` for cards

### Buttons

- Primary: `bg-accent-primary text-white rounded-lg px-5 py-2.5 text-sm font-medium transition-opacity hover:opacity-90`
- Secondary: `border border-accent-primary text-accent-primary rounded-lg px-5 py-2.5 text-sm font-medium`
- All buttons need `style={{ transitionDuration: "var(--duration-micro)" }}`

### Do NOT

- Use dark themes or cold color palettes
- Use purple gradients
- Make pages data-dense or dashboard-like
- Use generic stock-photo aesthetics
- Add visual clutter
- Use technical jargon in any user-facing copy

## Tech Stack

- Next.js 14+ (App Router)
- Tailwind CSS (v4, config in `src/app/globals.css` via `@theme`)
- Framer Motion available for animations (already installed)
- All pages are under `src/app/` as `page.tsx` files

## Existing Page to Reference

Read `src/app/page.tsx` (current landing page) and `src/app/login/page.tsx` (login page) for the existing style. The new pages should feel like they belong to the same site.

## Navigation

All public pages should have consistent navigation:
- A simple top nav bar with: Trellis logo (left), nav links (Pricing, Blog, Help), and a "Get Started" / "Sign In" button (right)
- Footer with the same links plus copyright

The nav should be a shared component that all public pages use. Create it at `src/components/marketing/NavBar.tsx` and `src/components/marketing/Footer.tsx`.

## Important Notes

- These are PUBLIC pages — no authentication required. They should be added to the public routes in `src/middleware.ts` (currently `/`, `/login`, `/auth/callback`, `/api/cron/*` are public).
- The middleware at `src/middleware.ts` redirects unauthenticated users to `/login`. New public pages need to be added to the public route list.
- Do NOT modify any existing app pages (chat, team, interview) or backend code.
- Focus on clean, professional, warm pages that make non-technical users feel welcome.
- All copy should be written for a consumer audience, not developers.
