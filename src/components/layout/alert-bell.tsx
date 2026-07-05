"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { getAlertCount } from "@/lib/actions/alerts";

export function AlertBell() {
  const [count, setCount] = useState(0);
  useEffect(() => { getAlertCount().then(setCount).catch(() => {}); }, []);
  return (
    <Link href="/alerts" className="group relative flex h-8 w-8 items-center justify-center rounded-xl border border-border bg-card/60 text-muted-foreground backdrop-blur-sm transition-all hover:border-primary/40 hover:text-foreground" title="การแจ้งเตือน">
      <Bell className="h-3.5 w-3.5" />
      {count > 0 && (
        <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[9px] font-bold text-white">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
