import Link from "next/link";

export function Footer() {
  return (
    <footer className="border-t border-border-subtle">
      <div className="max-w-5xl mx-auto px-6 py-16">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-10">
          {/* Brand */}
          <div className="space-y-3">
            <Link
              href="/"
              className="font-[family-name:var(--font-display)] text-lg font-semibold text-accent-primary"
            >
              Trellis
            </Link>
            <p className="text-sm text-text-secondary leading-relaxed max-w-xs">
              Build AI agent teams that collaborate on your work. Better output,
              less back-and-forth.
            </p>
          </div>

          {/* Product */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
              Product
            </h3>
            <nav className="space-y-2" aria-label="Product links">
              <Link
                href="/pricing"
                className="block text-sm text-text-secondary hover:text-accent-primary transition-colors"
                style={{ transitionDuration: "var(--duration-micro)" }}
              >
                Pricing
              </Link>
              <Link
                href="/blog"
                className="block text-sm text-text-secondary hover:text-accent-primary transition-colors"
                style={{ transitionDuration: "var(--duration-micro)" }}
              >
                Blog
              </Link>
            </nav>
          </div>

          {/* Resources */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
              Resources
            </h3>
            <nav className="space-y-2" aria-label="Resource links">
              <Link
                href="/help"
                className="block text-sm text-text-secondary hover:text-accent-primary transition-colors"
                style={{ transitionDuration: "var(--duration-micro)" }}
              >
                Help
              </Link>
              <Link
                href="/about"
                className="block text-sm text-text-secondary hover:text-accent-primary transition-colors"
                style={{ transitionDuration: "var(--duration-micro)" }}
              >
                About
              </Link>
            </nav>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-border-subtle flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-text-secondary">
          <p>&copy; 2026 Trellis. All rights reserved.</p>
          <p>Powered by Claude, by Anthropic</p>
        </div>
      </div>
    </footer>
  );
}
