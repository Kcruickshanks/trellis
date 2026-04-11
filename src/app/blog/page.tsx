import type { Metadata } from "next";
import { NavBar } from "@/components/marketing/NavBar";
import { Footer } from "@/components/marketing/Footer";
import { FadeIn } from "@/components/marketing/FadeIn";

export const metadata: Metadata = {
  title: "Blog \u2014 Trellis",
  description: "Updates, guides, and stories from the Trellis team.",
};

export default function BlogPage() {
  return (
    <>
      <NavBar />

      <main className="px-6 pt-32 pb-24">
        <div className="max-w-3xl mx-auto">
          <FadeIn>
            <div className="text-center space-y-4 mb-20">
              <h1 className="font-[family-name:var(--font-display)] text-4xl md:text-5xl font-semibold text-accent-primary">
                Blog
              </h1>
              <p className="text-lg text-text-secondary">
                Updates, guides, and stories from the Trellis team
              </p>
            </div>
          </FadeIn>

          {/* Empty state */}
          <FadeIn delay={0.2}>
            <div className="flex flex-col items-center justify-center py-20 space-y-6">
              {/* Leaf icon */}
              <svg
                width="48"
                height="48"
                viewBox="0 0 48 48"
                fill="none"
                className="text-accent-soft"
                aria-hidden="true"
              >
                <path
                  d="M24 6C14 16 12 26 15 34c1.5 4 5 7 9 7s7.5-3 9-7c3-8 1-18-9-28z"
                  fill="currentColor"
                  fillOpacity="0.15"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
                <path
                  d="M24 42V18"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
                <path
                  d="M24 26c-3.5-2-6.5-1.5-8.5 0"
                  stroke="currentColor"
                  strokeWidth="1"
                  strokeLinecap="round"
                  opacity="0.6"
                />
                <path
                  d="M24 22c3-2 5.5-1 7 1"
                  stroke="currentColor"
                  strokeWidth="1"
                  strokeLinecap="round"
                  opacity="0.6"
                />
              </svg>

              <div className="text-center space-y-2">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold text-text-primary">
                  Coming soon
                </h2>
                <p className="text-sm text-text-secondary max-w-sm leading-relaxed">
                  We&apos;re working on our first posts. Check back soon for
                  guides, updates, and stories about building with AI teams.
                </p>
              </div>
            </div>
          </FadeIn>
        </div>
      </main>

      <Footer />
    </>
  );
}
