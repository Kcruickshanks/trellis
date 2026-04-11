"use client";

import { useState, useEffect } from "react";
import Link from "next/link";

const NAV_LINKS = [
  { href: "/pricing", label: "Pricing" },
  { href: "/blog", label: "Blog" },
  { href: "/help", label: "Help" },
] as const;

export function NavBar() {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    function onScroll() {
      setScrolled(window.scrollY > 20);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={`fixed top-0 inset-x-0 z-50 transition-all ${
        scrolled || menuOpen
          ? "bg-bg-primary/90 backdrop-blur-md border-b border-border-subtle"
          : "bg-transparent"
      }`}
      style={{ transitionDuration: "var(--duration-element)" }}
    >
      <nav
        className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between"
        aria-label="Main"
      >
        <Link
          href="/"
          className="font-[family-name:var(--font-display)] text-xl font-semibold text-accent-primary"
        >
          Trellis
        </Link>

        <div className="hidden sm:flex items-center gap-8">
          {NAV_LINKS.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className="text-sm font-medium text-text-secondary hover:text-accent-primary transition-colors"
              style={{ transitionDuration: "var(--duration-micro)" }}
            >
              {label}
            </Link>
          ))}

          <Link
            href="/login"
            className="bg-accent-primary text-bg-primary rounded-lg px-5 py-2 text-sm font-medium transition-opacity hover:opacity-90"
            style={{ transitionDuration: "var(--duration-micro)" }}
          >
            Get Started
          </Link>
        </div>

        <button
          className="sm:hidden p-2 -mr-2 text-text-primary"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          >
            {menuOpen ? (
              <>
                <line x1="5" y1="5" x2="15" y2="15" />
                <line x1="15" y1="5" x2="5" y2="15" />
              </>
            ) : (
              <>
                <line x1="3" y1="6" x2="17" y2="6" />
                <line x1="3" y1="10" x2="17" y2="10" />
                <line x1="3" y1="14" x2="17" y2="14" />
              </>
            )}
          </svg>
        </button>
      </nav>

      {menuOpen && (
        <div className="sm:hidden bg-bg-elevated/95 backdrop-blur-md border-b border-border-subtle px-6 pb-4 pt-2 space-y-1">
          {NAV_LINKS.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              onClick={() => setMenuOpen(false)}
              className="block rounded-lg px-3 py-2.5 text-sm font-medium text-text-secondary hover:text-accent-primary hover:bg-bg-surface/60 transition-colors"
              style={{ transitionDuration: "var(--duration-micro)" }}
            >
              {label}
            </Link>
          ))}
          <div className="pt-2">
            <Link
              href="/login"
              onClick={() => setMenuOpen(false)}
              className="block w-full text-center bg-accent-primary text-bg-primary rounded-lg px-5 py-2.5 text-sm font-medium transition-opacity hover:opacity-90"
              style={{ transitionDuration: "var(--duration-micro)" }}
            >
              Get Started
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
