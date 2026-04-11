import type { Metadata } from "next";
import Link from "next/link";
import { NavBar } from "@/components/marketing/NavBar";
import { Footer } from "@/components/marketing/Footer";
import { FadeIn } from "@/components/marketing/FadeIn";

export const metadata: Metadata = {
  title: "About \u2014 Trellis",
  description:
    "The vision behind Trellis \u2014 AI that feels like a team, not a tool.",
};

export default function AboutPage() {
  return (
    <>
      <NavBar />

      <main className="px-6 pt-32 pb-24">
        <div className="max-w-2xl mx-auto">
          <FadeIn>
            <h1 className="font-[family-name:var(--font-display)] text-4xl md:text-5xl font-semibold text-accent-primary mb-10">
              About Trellis
            </h1>
          </FadeIn>

          <div className="space-y-6 text-text-secondary leading-relaxed">
            <FadeIn delay={0.1}>
              <p>
                Most AI tools give you one agent in a chat box. You type, it
                responds, you iterate. For simple questions, that works. But for
                real work &mdash; research that feeds into writing, analysis that
                informs strategy, drafts that need review &mdash; a single agent
                falls short.
              </p>
            </FadeIn>

            <FadeIn delay={0.18}>
              <p>
                Trellis is different. You build a team of AI specialists that
                collaborate on your tasks. Each agent has a name, a personality,
                and a specialty. Your team lead coordinates their work, and you
                see every step of the process.
              </p>
            </FadeIn>

            <FadeIn delay={0.26}>
              <p className="font-[family-name:var(--font-display)] text-lg text-text-primary font-medium">
                We believe AI should feel like having a team, not using a tool.
              </p>
            </FadeIn>

            <FadeIn delay={0.34}>
              <div className="border-t border-border-subtle my-10" />
            </FadeIn>

            <FadeIn delay={0.38}>
              <div>
                <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold text-text-primary mb-3">
                  Currently in beta
                </h2>
                <p>
                  Trellis is in private beta with a small group of testers.
                  We&apos;re building in the open, shipping weekly, and letting
                  real users shape the product. If you&apos;re interested in
                  trying it out, we&apos;d love to hear from you.
                </p>
              </div>
            </FadeIn>

            <FadeIn delay={0.44}>
              <div>
                <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold text-text-primary mt-10 mb-3">
                  Built by
                </h2>
                <p>
                  Trellis is built by Kyle Cruickshanks &mdash; a business
                  intelligence professional with over a decade of experience
                  helping teams make better decisions with data. Trellis grew
                  from a simple question: what if AI felt less like a tool and
                  more like a team you could actually rely on?
                </p>
              </div>
            </FadeIn>

            <FadeIn delay={0.5}>
              <div className="mt-10">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 bg-accent-primary text-bg-primary rounded-lg px-7 py-3 text-base font-medium transition-opacity hover:opacity-90"
                  style={{ transitionDuration: "var(--duration-micro)" }}
                >
                  Try Trellis
                  <span aria-hidden="true">&rarr;</span>
                </Link>
              </div>
            </FadeIn>
          </div>
        </div>
      </main>

      <Footer />
    </>
  );
}
