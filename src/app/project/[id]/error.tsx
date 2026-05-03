"use client";

export default function ProjectError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex h-screen items-center justify-center bg-bg-primary px-6">
      <div className="max-w-sm text-center space-y-4">
        <div className="text-4xl">🌿</div>
        <h1 className="font-[family-name:var(--font-display)] text-xl font-semibold text-text-primary">
          Something went wrong
        </h1>
        <p className="text-sm text-text-secondary leading-relaxed">
          {error.message || "An unexpected error occurred while loading the project."}
        </p>
        <button
          onClick={reset}
          className="rounded-lg bg-accent-primary px-5 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90"
          style={{ transitionDuration: "var(--duration-micro)" }}
        >
          Try again
        </button>
      </div>
    </div>
  );
}
