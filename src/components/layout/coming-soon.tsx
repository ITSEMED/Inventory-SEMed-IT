import { TopBar } from "@/components/layout/topbar";
import { Construction } from "lucide-react";

interface ComingSoonProps {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
}

export function ComingSoon({ title, subtitle, icon }: ComingSoonProps) {
  return (
    <div className="flex h-full flex-col">
      <TopBar title={title} subtitle={subtitle} />
      <div className="flex flex-1 flex-col items-center justify-center gap-5 p-12 text-center">
        {/* Icon */}
        <div className="surface relative flex h-16 w-16 items-center justify-center">
          <div className="absolute inset-0 rounded-[inherit] bg-primary/5 blur-md" />
          <div className="relative z-10 text-muted-foreground">
            {icon ?? <Construction className="h-7 w-7" />}
          </div>
        </div>

        {/* Text */}
        <div className="max-w-xs">
          <h2 className="font-manrope text-sm font-semibold tracking-tight text-foreground">กำลังพัฒนา</h2>
          <p className="mt-1.5 text-xs leading-relaxed tracking-tight text-muted-foreground">
            หน้านี้อยู่ระหว่างการพัฒนา จะเปิดใช้งานเร็วๆ นี้
          </p>
        </div>

        {/* Badge */}
        <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card/60 px-3 py-1.5 backdrop-blur-sm">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" />
          <span className="text-[11px] font-medium tracking-tight text-muted-foreground">In Development</span>
        </div>
      </div>
    </div>
  );
}
