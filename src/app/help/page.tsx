import type { Metadata } from "next";
import { NavBar } from "@/components/marketing/NavBar";
import { Footer } from "@/components/marketing/Footer";
import { FadeIn } from "@/components/marketing/FadeIn";
import { FAQ } from "@/components/marketing/FAQ";

export const metadata: Metadata = {
  title: "Help & Getting Started \u2014 Trellis",
  description:
    "Everything you need to start working with your AI team on Trellis.",
};

const STEPS = [
  {
    number: "1",
    title: "Sign up and confirm your email",
    description:
      "Create your account with an email and password. You\u2019ll get a confirmation link \u2014 click it to activate your account.",
  },
  {
    number: "2",
    title: "Meet your team lead",
    description:
      "Your first conversation is a short interview. You\u2019ll name your team lead and choose their communication style. This takes about two minutes.",
  },
  {
    number: "3",
    title: "Add specialist agents",
    description:
      "Head to your team page and create specialists \u2014 a researcher, writer, analyst, or whatever your work needs. Each one is set up through a quick interview.",
  },
  {
    number: "4",
    title: "Start chatting",
    description:
      "Open a conversation and tell your team lead what you need. They\u2019ll figure out which specialists to involve and coordinate the whole thing.",
  },
  {
    number: "5",
    title: "Organize with projects",
    description:
      "Create projects to group your conversations by topic. Your team works across all projects, but your conversations stay organized.",
  },
];

const FAQ_ITEMS = [
  {
    question: "What is a team lead?",
    answer:
      "Your team lead is your main AI contact. When you send a message, your team lead reads it, decides which specialists to involve, coordinates their work, and delivers the final result. Think of them as a project manager for your AI team.",
  },
  {
    question: "What are specialists?",
    answer:
      "Specialists are AI agents with specific skills \u2014 research, writing, analysis, strategy, and more. Each one is created through a short interview where you define their focus and personality.",
  },
  {
    question: "How do projects work?",
    answer:
      "Projects group your conversations by topic or endeavor. Your team is shared across all projects, but memories and context stay focused within each project to keep things relevant.",
  },
  {
    question: "Does it remember things?",
    answer:
      "Yes. Your team builds memory over time \u2014 preferences, corrections, facts, and patterns. This memory carries across conversations so you don\u2019t have to repeat yourself.",
  },
  {
    question: "What if something goes wrong?",
    answer:
      "Trellis is in beta, so you might hit rough edges. If something isn\u2019t working right, let us know \u2014 your feedback is what helps us make it better.",
  },
];

export default function HelpPage() {
  return (
    <>
      <NavBar />

      <main className="px-6 pt-32 pb-24">
        <div className="max-w-3xl mx-auto">
          {/* Header */}
          <FadeIn>
            <div className="text-center space-y-4 mb-16">
              <h1 className="font-[family-name:var(--font-display)] text-4xl md:text-5xl font-semibold text-accent-primary">
                Help &amp; Getting Started
              </h1>
              <p className="text-lg text-text-secondary">
                Everything you need to start working with your AI team.
              </p>
            </div>
          </FadeIn>

          {/* Getting Started Steps */}
          <FadeIn delay={0.1}>
            <h2 className="font-[family-name:var(--font-display)] text-2xl font-semibold text-accent-primary mb-8">
              Getting started
            </h2>
          </FadeIn>

          <div className="space-y-6 mb-20">
            {STEPS.map((step, i) => (
              <FadeIn key={step.number} delay={0.15 + i * 0.08}>
                <div className="flex gap-5">
                  <div className="shrink-0 w-9 h-9 rounded-full bg-accent-soft/20 flex items-center justify-center mt-0.5">
                    <span className="font-[family-name:var(--font-display)] text-sm font-semibold text-accent-primary">
                      {step.number}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-medium text-text-primary">
                      {step.title}
                    </h3>
                    <p className="text-sm text-text-secondary leading-relaxed">
                      {step.description}
                    </p>
                  </div>
                </div>
              </FadeIn>
            ))}
          </div>

          {/* FAQ */}
          <FadeIn delay={0.5}>
            <h2 className="font-[family-name:var(--font-display)] text-2xl font-semibold text-accent-primary mb-8">
              Frequently asked questions
            </h2>
          </FadeIn>

          <FadeIn delay={0.55}>
            <FAQ items={FAQ_ITEMS} />
          </FadeIn>
        </div>
      </main>

      <Footer />
    </>
  );
}
