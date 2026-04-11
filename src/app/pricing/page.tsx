import type { Metadata } from "next";
import Link from "next/link";
import { NavBar } from "@/components/marketing/NavBar";
import { Footer } from "@/components/marketing/Footer";
import { FadeIn } from "@/components/marketing/FadeIn";
import { FAQ } from "@/components/marketing/FAQ";

export const metadata: Metadata = {
  title: "Pricing \u2014 Trellis",
  description:
    "Simple, honest pricing for Trellis. Free during beta with everything included.",
};

const FEATURES = [
  "Unlimited conversations",
  "Full team of AI specialists",
  "Memory that learns over time",
  "All agent archetypes",
  "Priority feedback channel",
];

const FAQ_ITEMS = [
  {
    question: "Is it really free?",
    answer:
      "Yes. During the beta period, everything is included at no cost. We want real feedback before we finalize pricing.",
  },
  {
    question: "Will my work be saved?",
    answer:
      "Absolutely. Your conversations, agents, and memories all persist. Nothing disappears when beta ends.",
  },
  {
    question: "What AI model powers it?",
    answer:
      "Claude by Anthropic \u2014 one of the most capable AI models available. Your agents use Claude for all their work.",
  },
  {
    question: "Do I need any technical skills?",
    answer:
      "None. If you can have a conversation, you can use Trellis. Everything is designed for non-technical people.",
  },
  {
    question: "How do I get an invite?",
    answer:
      "Beta access is by invitation. If you\u2019re interested, reach out \u2014 we\u2019re growing the beta group gradually.",
  },
];

export default function PricingPage() {
  return (
    <>
      <NavBar />

      <main className="px-6 pt-32 pb-24">
        <div className="max-w-3xl mx-auto">
          {/* Header */}
          <FadeIn>
            <div className="text-center space-y-4 mb-16">
              <h1 className="font-[family-name:var(--font-display)] text-4xl md:text-5xl font-semibold text-accent-primary">
                Simple, honest pricing
              </h1>
              <p className="text-lg text-text-secondary max-w-xl mx-auto">
                No tricks. No tiers to decode. Just one plan that includes
                everything.
              </p>
            </div>
          </FadeIn>

          {/* Beta card */}
          <FadeIn delay={0.15}>
            <div className="bg-bg-elevated border border-border-subtle rounded-2xl p-10 md:p-12 max-w-lg mx-auto mb-8">
              <div className="flex items-start justify-between mb-6">
                <div>
                  <h2 className="font-[family-name:var(--font-display)] text-2xl font-semibold text-text-primary">
                    Beta Access
                  </h2>
                  <p className="text-sm text-text-secondary mt-1">
                    Everything included
                  </p>
                </div>
                <span className="text-xs font-semibold uppercase tracking-wider bg-accent-soft/20 text-accent-primary px-3 py-1 rounded-full">
                  Invite Only
                </span>
              </div>

              <div className="mb-8">
                <span className="font-[family-name:var(--font-display)] text-5xl font-semibold text-accent-primary">
                  Free
                </span>
                <span className="text-text-secondary ml-2">during beta</span>
              </div>

              <ul className="space-y-3 mb-8">
                {FEATURES.map((feature) => (
                  <li
                    key={feature}
                    className="flex items-center gap-3 text-sm text-text-primary"
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 16 16"
                      fill="none"
                      className="shrink-0 text-accent-soft"
                      aria-hidden="true"
                    >
                      <path
                        d="M3 8.5l3.5 3.5L13 5"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    {feature}
                  </li>
                ))}
              </ul>

              <Link
                href="/login"
                className="block w-full text-center bg-accent-primary text-bg-primary rounded-lg px-5 py-3 text-sm font-medium transition-opacity hover:opacity-90"
                style={{ transitionDuration: "var(--duration-micro)" }}
              >
                Get Started
              </Link>
            </div>
          </FadeIn>

          <FadeIn delay={0.25}>
            <p className="text-center text-sm text-text-secondary mb-24">
              When we launch publicly, beta testers get early adopter pricing.
              We&apos;ll always keep it simple.
            </p>
          </FadeIn>

          {/* FAQ */}
          <FadeIn delay={0.3}>
            <h2 className="font-[family-name:var(--font-display)] text-2xl font-semibold text-accent-primary text-center mb-8">
              Frequently asked questions
            </h2>
          </FadeIn>

          <FadeIn delay={0.35}>
            <FAQ items={FAQ_ITEMS} />
          </FadeIn>
        </div>
      </main>

      <Footer />
    </>
  );
}
