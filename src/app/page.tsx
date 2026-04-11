import type { Metadata } from "next";
import Link from "next/link";
import { NavBar } from "@/components/marketing/NavBar";
import { Footer } from "@/components/marketing/Footer";
import { FadeIn } from "@/components/marketing/FadeIn";

export const metadata: Metadata = {
  title: "Trellis — Your AI Team, Ready to Work",
  description:
    "Build a team of AI specialists that research, write, analyze, and strategize together. No code required.",
};

const STEPS = [
  {
    number: "1",
    title: "Meet your team lead",
    description:
      "Start with a quick conversation \u2014 your team lead learns your name, your goals, and how you like to work. Think of it like hiring your first teammate.",
  },
  {
    number: "2",
    title: "Add specialists",
    description:
      "Build your roster with researchers, writers, analysts, and more. Each specialist is created through a short interview, not a settings page.",
  },
  {
    number: "3",
    title: "Watch them collaborate",
    description:
      "Tell your team lead what you need. They assign the right specialists, coordinate the work, and show you every step of the process.",
  },
];

const DIFFERENTIATORS = [
  {
    title: "See the work happening",
    description:
      "Most AI is a black box. Trellis shows you which agents are working, what they\u2019re finding, and how they build on each other\u2019s work.",
  },
  {
    title: "Memory that grows",
    description:
      "Your team remembers preferences, corrections, and context across every conversation. They get better the more you work together.",
  },
  {
    title: "No code required",
    description:
      "No prompts to engineer. No settings to configure. Describe what you want in plain language and your team handles the rest.",
  },
  {
    title: "A team, not a tool",
    description:
      "Each agent has a name, personality, and specialty. Talk to your team lead and let them coordinate \u2014 like managing people, not software.",
  },
];

const USE_CASES = [
  {
    accent: "bg-card-researcher",
    title: "Research and write",
    description:
      "Your researcher finds real sources. Your writer crafts the narrative. Your team lead makes sure it all comes together.",
  },
  {
    accent: "bg-card-analyst",
    title: "Analyze and strategize",
    description:
      "Your analyst breaks down the numbers. Your strategist turns insights into a plan you can act on.",
  },
  {
    accent: "bg-card-reviewer",
    title: "Draft, review, and refine",
    description:
      "Get a first draft, have it reviewed against your standards, then refine until it\u2019s exactly right.",
  },
];

export default function LandingPage() {
  return (
    <>
      <NavBar />

      <main>
        {/* ── Hero ── */}
        <section className="relative overflow-hidden min-h-[80vh] md:min-h-[85vh] flex items-center justify-center px-6 pt-16">
          {/* Decorative background */}
          <div className="absolute inset-0 -z-10" aria-hidden="true">
            <div className="absolute top-[15%] left-[10%] w-72 h-72 rounded-full bg-accent-soft opacity-[0.07] blur-3xl" />
            <div className="absolute top-[25%] right-[8%] w-64 h-64 rounded-full bg-accent-warm opacity-[0.06] blur-3xl" />
            <div className="absolute bottom-[20%] left-[40%] w-56 h-56 rounded-full bg-card-researcher opacity-[0.04] blur-3xl" />
          </div>

          <div className="max-w-3xl text-center space-y-8">
            <FadeIn>
              <h1 className="font-[family-name:var(--font-display)] text-5xl md:text-6xl lg:text-7xl font-semibold tracking-tight text-accent-primary leading-[1.1]">
                Your AI team,
                <br className="hidden sm:block" />
                {" "}ready to work.
              </h1>
            </FadeIn>

            <FadeIn delay={0.15}>
              <p className="text-lg md:text-xl text-text-secondary leading-relaxed max-w-2xl mx-auto">
                Build a team of AI specialists that research, write, analyze,
                and strategize together. Just tell your team lead what you
                need &mdash; no code required.
              </p>
            </FadeIn>

            <FadeIn delay={0.3}>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 bg-accent-primary text-bg-primary rounded-lg px-7 py-3 text-base font-medium transition-opacity hover:opacity-90"
                  style={{ transitionDuration: "var(--duration-micro)" }}
                >
                  Start Building Your Team
                  <span aria-hidden="true">&rarr;</span>
                </Link>
                <a
                  href="#how-it-works"
                  className="inline-flex items-center gap-2 border border-accent-primary text-accent-primary rounded-lg px-7 py-3 text-base font-medium transition-opacity hover:opacity-80"
                  style={{ transitionDuration: "var(--duration-micro)" }}
                >
                  See How It Works
                </a>
              </div>
            </FadeIn>
          </div>
        </section>

        {/* ── How It Works ── */}
        <section
          id="how-it-works"
          className="bg-bg-surface/50 px-6 py-24 md:py-32"
        >
          <div className="max-w-5xl mx-auto">
            <FadeIn>
              <h2 className="font-[family-name:var(--font-display)] text-3xl md:text-4xl font-semibold text-accent-primary text-center mb-16">
                Three steps to better output
              </h2>
            </FadeIn>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-12 md:gap-8">
              {STEPS.map((step, i) => (
                <FadeIn key={step.number} delay={i * 0.12}>
                  <div className="text-center space-y-4">
                    <div className="mx-auto w-12 h-12 rounded-full bg-accent-soft/20 flex items-center justify-center">
                      <span className="font-[family-name:var(--font-display)] text-lg font-semibold text-accent-primary">
                        {step.number}
                      </span>
                    </div>
                    <h3 className="font-[family-name:var(--font-display)] text-xl font-semibold text-text-primary">
                      {step.title}
                    </h3>
                    <p className="text-sm text-text-secondary leading-relaxed max-w-sm mx-auto">
                      {step.description}
                    </p>
                  </div>
                </FadeIn>
              ))}
            </div>
          </div>
        </section>

        {/* ── What Makes It Different ── */}
        <section className="px-6 py-24 md:py-32">
          <div className="max-w-5xl mx-auto">
            <FadeIn>
              <h2 className="font-[family-name:var(--font-display)] text-3xl md:text-4xl font-semibold text-accent-primary text-center mb-4">
                Not just another chatbot
              </h2>
            </FadeIn>
            <FadeIn delay={0.1}>
              <p className="text-text-secondary text-center mb-16 max-w-2xl mx-auto">
                Single-agent AI tools hit a ceiling fast. Trellis breaks
                through it with visible, collaborative teamwork.
              </p>
            </FadeIn>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {DIFFERENTIATORS.map((item, i) => (
                <FadeIn key={item.title} delay={i * 0.1}>
                  <div className="bg-bg-elevated border border-border-subtle rounded-xl p-8 space-y-3 h-full">
                    <h3 className="font-[family-name:var(--font-display)] text-lg font-semibold text-text-primary">
                      {item.title}
                    </h3>
                    <p className="text-sm text-text-secondary leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                </FadeIn>
              ))}
            </div>
          </div>
        </section>

        {/* ── Use Cases ── */}
        <section className="bg-bg-surface/50 px-6 py-24 md:py-32">
          <div className="max-w-5xl mx-auto">
            <FadeIn>
              <h2 className="font-[family-name:var(--font-display)] text-3xl md:text-4xl font-semibold text-accent-primary text-center mb-16">
                What your team can do
              </h2>
            </FadeIn>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {USE_CASES.map((item, i) => (
                <FadeIn key={item.title} delay={i * 0.12}>
                  <div className="bg-bg-elevated border border-border-subtle rounded-xl overflow-hidden h-full">
                    <div className={`h-1 ${item.accent}`} />
                    <div className="p-7 space-y-3">
                      <h3 className="font-[family-name:var(--font-display)] text-lg font-semibold text-text-primary">
                        {item.title}
                      </h3>
                      <p className="text-sm text-text-secondary leading-relaxed">
                        {item.description}
                      </p>
                    </div>
                  </div>
                </FadeIn>
              ))}
            </div>
          </div>
        </section>

        {/* ── Final CTA ── */}
        <section className="px-6 py-24 md:py-32">
          <div className="max-w-3xl mx-auto">
            <FadeIn>
              <div className="bg-bg-surface rounded-2xl p-10 md:p-16 text-center space-y-6">
                <h2 className="font-[family-name:var(--font-display)] text-3xl md:text-4xl font-semibold text-accent-primary">
                  Ready to grow your team?
                </h2>
                <p className="text-text-secondary leading-relaxed max-w-lg mx-auto">
                  Start with your team lead &mdash; it takes about two
                  minutes. Free during beta, and early adopter pricing when we
                  launch.
                </p>
                <div className="pt-2">
                  <Link
                    href="/login"
                    className="inline-flex items-center gap-2 bg-accent-primary text-bg-primary rounded-lg px-7 py-3 text-base font-medium transition-opacity hover:opacity-90"
                    style={{ transitionDuration: "var(--duration-micro)" }}
                  >
                    Get Started &mdash; It&apos;s Free
                    <span aria-hidden="true">&rarr;</span>
                  </Link>
                </div>
              </div>
            </FadeIn>
          </div>
        </section>
      </main>

      <Footer />
    </>
  );
}
