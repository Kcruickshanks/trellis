import { SidebarLayout } from "@/components/sidebar/SidebarLayout";
import { SharedMemoryClient } from "@/components/memory/SharedMemoryClient";

export const metadata = {
  title: "Memory · Trellis",
};

export default function MemoryPage() {
  return (
    <SidebarLayout>
      {/* SidebarLayout's <main> is the canonical scroll container. This
          wrapper just provides background + a min-height so short content
          still paints the bg-primary backdrop edge-to-edge. */}
      <div className="min-h-full" style={{ background: "var(--color-bg-primary)" }}>
        <SharedMemoryClient />
      </div>
    </SidebarLayout>
  );
}
