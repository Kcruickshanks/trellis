import { SidebarLayout } from "@/components/sidebar/SidebarLayout";
import { SharedMemory } from "@/components/memory/SharedMemory";

export const metadata = {
  title: "Memory · Trellis",
};

export default function MemoryPage() {
  return (
    <SidebarLayout>
      <div className="min-h-full" style={{ background: "var(--color-bg-primary)" }}>
        <SharedMemory />
      </div>
    </SidebarLayout>
  );
}
