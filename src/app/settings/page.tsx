"use client";

import { Suspense, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { SidebarLayout } from "@/components/sidebar/SidebarLayout";
import { ConfirmationDialog } from "@/components/settings/ConfirmationDialog";
import { toast } from "sonner";

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-bg-primary">
          <p className="animate-pulse text-text-secondary">Loading settings...</p>
        </div>
      }
    >
      <SidebarLayout>
        <SettingsContent />
      </SidebarLayout>
    </Suspense>
  );
}

function SettingsContent() {
  const router = useRouter();
  const [email, setEmail] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState<string>("");
  const [about, setAbout] = useState<string>("");
  const [loadedDisplayName, setLoadedDisplayName] = useState<string>("");
  const [loadedAbout, setLoadedAbout] = useState<string>("");
  const [isSaving, setIsSaving] = useState(false);
  const [showResetDialog, setShowResetDialog] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  useEffect(() => {
    async function loadProfile() {
      try {
        const [profileRes, authRes] = await Promise.all([
          fetch("/api/user/profile"),
          import("@/lib/supabase/client").then(({ createAuthBrowserClient }) => {
            const supabase = createAuthBrowserClient();
            return supabase.auth.getUser();
          }),
        ]);

        if (profileRes.ok) {
          const profile = (await profileRes.json()) as { displayName?: string | null; about?: string | null };
          const nextDisplayName = profile.displayName ?? "";
          const nextAbout = profile.about ?? "";
          setDisplayName(nextDisplayName);
          setAbout(nextAbout);
          setLoadedDisplayName(nextDisplayName);
          setLoadedAbout(nextAbout);
        }
        setEmail(authRes.data.user?.email ?? null);
      } catch {
        // Non-fatal — display will just show placeholders
      }
    }
    loadProfile();
  }, []);

  const dirty =
    displayName.trim() !== loadedDisplayName.trim() ||
    about.trim() !== loadedAbout.trim();

  async function handleSaveProfile() {
    setIsSaving(true);
    try {
      const trimmedName = displayName.trim();
      const trimmedAbout = about.trim();
      const body: { displayName?: string | null; about?: string | null } = {};
      if (trimmedName !== loadedDisplayName.trim()) {
        body.displayName = trimmedName.length > 0 ? trimmedName : null;
      }
      if (trimmedAbout !== loadedAbout.trim()) {
        body.about = trimmedAbout.length > 0 ? trimmedAbout : null;
      }

      const res = await fetch("/api/user/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `Save failed (${res.status})`);
      }

      setLoadedDisplayName(trimmedName);
      setLoadedAbout(trimmedAbout);
      toast.success("Profile updated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save profile");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleReset() {
    setIsResetting(true);
    try {
      const res = await fetch("/api/user/reset", { method: "POST" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `Reset failed (${res.status})`);
      }

      // Clear persisted Zustand stores
      localStorage.removeItem("trellis-workspace");
      localStorage.removeItem("trellis-panel");

      toast.success("Account reset successfully");
      setShowResetDialog(false);

      // Redirect to chat — the has-team-lead check will redirect to onboarding
      setTimeout(() => router.push("/chat"), 500);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to reset account");
    } finally {
      setIsResetting(false);
    }
  }

  const initials =
    displayName.trim().length > 0
      ? displayName.trim().slice(0, 2).toUpperCase()
      : email
        ? email.split("@")[0].slice(0, 2).toUpperCase()
        : "??";

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto max-w-2xl px-6 py-10">
        {/* Page header */}
        <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold text-text-primary">
          Settings
        </h1>
        <p className="mt-1 text-sm text-text-secondary">
          Manage your account and preferences.
        </p>

        {/* Account Section */}
        <section className="mt-8">
          <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold text-text-primary">
            Account
          </h2>

          {/* User Info Card */}
          <div className="mt-4 rounded-xl border border-border-subtle bg-bg-elevated p-5">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft">
                <span className="text-lg font-semibold text-white">{initials}</span>
              </div>
              <div>
                <div className="text-sm font-medium text-text-primary">
                  {displayName.trim().length > 0 ? displayName.trim() : "No name set"}
                </div>
                <div className="text-xs text-text-secondary">
                  {email ?? "Loading..."}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Profile Section */}
        <section className="mt-10">
          <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold text-text-primary">
            Your profile
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            What your team knows about you, so they can talk to you like a person — not an inbox.
          </p>

          <div className="mt-4 space-y-5 rounded-xl border border-border-subtle bg-bg-elevated p-5">
            <div>
              <label
                htmlFor="profile-display-name"
                className="block text-sm font-medium text-text-primary"
              >
                What should we call you?
              </label>
              <p className="mt-1 text-xs text-text-secondary">
                First name, nickname, whatever you go by. Your team will greet you this way.
              </p>
              <input
                id="profile-display-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Kyle"
                maxLength={120}
                className="mt-2 w-full rounded-lg border border-border-subtle bg-white px-3 py-2 text-sm text-text-primary placeholder:text-text-secondary/60 focus:border-accent-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/20"
                style={{ transitionDuration: "var(--duration-micro)" }}
              />
            </div>

            <div>
              <label
                htmlFor="profile-about"
                className="block text-sm font-medium text-text-primary"
              >
                About you
              </label>
              <p className="mt-1 text-xs text-text-secondary">
                Where you live, what you do, how you think, anything else your team should know.
                Write it however you want — full sentences, a few bullets, whatever feels natural.
                Your whole team reads this before every response.
              </p>
              <textarea
                id="profile-about"
                value={about}
                onChange={(e) => setAbout(e.target.value)}
                placeholder="e.g. I'm a BI analyst in Toronto, 12 years in Tableau and BigQuery, currently building an AI product called Trellis. Non-developer but strong systems thinker. I like direct answers and hate fluff."
                rows={8}
                maxLength={4000}
                className="mt-2 w-full resize-y rounded-lg border border-border-subtle bg-white px-3 py-2 text-sm leading-relaxed text-text-primary placeholder:text-text-secondary/60 focus:border-accent-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/20"
                style={{ transitionDuration: "var(--duration-micro)" }}
              />
              <div className="mt-1 flex justify-between text-[11px] text-text-secondary/70">
                <span>
                  {about.trim().length === 0
                    ? "Empty — the team will only know what you tell them later."
                    : `${about.trim().length} characters`}
                </span>
                <span>{about.length} / 4000</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-border-subtle pt-4">
              {!dirty && loadedDisplayName.length + loadedAbout.length > 0 && (
                <span className="text-xs text-text-secondary">Saved</span>
              )}
              <button
                onClick={handleSaveProfile}
                disabled={!dirty || isSaving}
                className="rounded-lg bg-accent-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-primary/90 disabled:cursor-not-allowed disabled:bg-accent-primary/40"
                style={{ transitionDuration: "var(--duration-micro)" }}
              >
                {isSaving ? "Saving..." : "Save changes"}
              </button>
            </div>
          </div>
        </section>

        {/* Danger Zone */}
        <section className="mt-10">
          <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold text-[#C45D3E]">
            Danger Zone
          </h2>

          <div className="mt-4 rounded-xl border border-[#C45D3E]/20 bg-[#C45D3E]/5 p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-text-primary">
                  Reset Account
                </h3>
                <p className="mt-1 text-[13px] leading-relaxed text-text-secondary">
                  Delete all your data and start fresh. Your login stays — you&apos;ll
                  re-create your team lead from scratch. Useful for testing the
                  onboarding flow.
                </p>
              </div>
              <button
                onClick={() => setShowResetDialog(true)}
                className="shrink-0 rounded-lg border border-[#C45D3E]/30 bg-white px-4 py-2 text-sm font-medium text-[#C45D3E] transition-colors hover:bg-[#C45D3E] hover:text-white"
                style={{ transitionDuration: "var(--duration-micro)" }}
              >
                Reset
              </button>
            </div>
          </div>
        </section>

        {/* Placeholder for future sections */}
        <section className="mt-10 rounded-xl border border-border-subtle bg-bg-surface/50 p-5">
          <div className="text-center">
            <p className="text-sm text-text-secondary">
              More settings coming soon — notifications, preferences, billing.
            </p>
          </div>
        </section>
      </div>

      {/* Confirmation Dialog */}
      <ConfirmationDialog
        open={showResetDialog}
        title="Reset your account?"
        description="This will permanently delete all your data. Your login will be preserved — you'll start fresh with team lead creation."
        details={[
          "Your team lead and all agents",
          "All conversations and messages",
          "All memories and learned context",
          "All projects and workflow history",
          "Your Personal Context Profile",
        ]}
        confirmWord="RESET"
        confirmLabel="Reset Everything"
        onConfirm={handleReset}
        onCancel={() => setShowResetDialog(false)}
        loading={isResetting}
      />
    </div>
  );
}
