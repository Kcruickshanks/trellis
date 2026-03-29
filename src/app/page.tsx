export default function Home() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center px-6">
      <div className="max-w-2xl text-center space-y-8">
        {/* Logo / Wordmark */}
        <h1 className="font-[family-name:var(--font-display)] text-6xl font-semibold tracking-tight text-accent-primary">
          Trellis
        </h1>

        {/* Tagline */}
        <p className="font-[family-name:var(--font-display)] text-2xl font-normal text-text-secondary">
          Grow your AI team.
        </p>

        {/* Value prop */}
        <p className="text-lg text-text-secondary leading-relaxed max-w-lg mx-auto">
          Build AI agent teams that collaborate on your work.
          No code required. Better output than any single chat.
        </p>

        {/* CTA placeholder */}
        <div className="pt-4">
          <a
            href="/chat"
            className="inline-flex items-center gap-2 px-8 py-3 rounded-lg
                       bg-accent-primary text-bg-primary font-medium text-base
                       transition-all hover:opacity-90"
            style={{ transitionDuration: "var(--duration-micro)" }}
          >
            Get Started
            <span aria-hidden="true">&rarr;</span>
          </a>
        </div>
      </div>

      {/* Subtle footer */}
      <footer className="absolute bottom-8 text-sm text-text-secondary">
        Simple interactions, visibly sophisticated results.
      </footer>
    </main>
  );
}
