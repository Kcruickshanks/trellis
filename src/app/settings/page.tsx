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
  const [displayName, setDisplayName] = useState<string | null>(null);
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
          const profile = (await profileRes.json()) as { displayName?: string };
          setDisplayName(profile.displayName ?? null);
        }
        setEmail(authRes.data.user?.email ?? null);
      } catch {
        // Non-fatal — display will just show placeholders
      }
    }
    loadProfile();
  }, []);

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
                <span className="text-lg font-semibold text-white">
                  {displayName
                    ? displayName.slice(0, 2).toUpperCase()
                    : email
                      ? email.split("@")[0].slice(0, 2).toUpperCase()
                      : "??"}
                </span>
              </div>
              <div>
                <div className="text-sm font-medium text-text-primary">
                  {displayName ?? "No name set"}
                </div>
                <div className="text-xs text-text-secondary">
                  {email ?? "Loading..."}
                </div>
              </div>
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
