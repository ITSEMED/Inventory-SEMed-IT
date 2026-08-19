"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

export function RefreshButton({ className }: { className?: string }) {
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);

  function handleRefresh() {
    setRefreshing(true);
    router.refresh();
    setTimeout(() => setRefreshing(false), 600);
  }

  return (
    <button
      type="button"
      onClick={handleRefresh}
      disabled={refreshing}
      className={cn(
        "flex items-center gap-1.5 rounded-lg border border-border bg-background/60 px-2.5 py-1 text-xs font-medium text-muted-foreground transition-[background-color,opacity] hover:bg-muted/40 disabled:opacity-50",
        className
      )}
    >
      <RefreshCw className={cn("h-3 w-3", refreshing && "animate-spin")} />
      รีเฟรชสถานะ
    </button>
  );
}
