import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return (
    <div className={cn("animate-pulse rounded-md bg-bg-surface", className)} />
  );
}

export function SkeletonLine({ className }: { className?: string }) {
  return <Skeleton className={cn("h-4 w-full", className)} />;
}

export function SkeletonCircle({ className }: { className?: string }) {
  return <Skeleton className={cn("h-8 w-8 rounded-full", className)} />;
}

export function SkeletonCard({ className }: { className?: string }) {
  return <Skeleton className={cn("h-[280px] w-[220px] rounded-2xl", className)} />;
}
