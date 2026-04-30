import { SidebarLayout } from "@/components/sidebar/SidebarLayout";
import { SharedMemory } from "@/components/memory/SharedMemory";

export const metadata = {
  title: "Memory · Trellis",
};

export default function MemoryPage() {
  return (
    <SidebarLayout>
      {/* SidebarLayout's <main> doesn't scroll; this wrapper does. */}
      <div className="h-full overflow-y-auto" style={{ background: "var(--color-bg-primary)" }}>
        <SharedMemory />
      </div>
    </SidebarLayout>
  );
}
