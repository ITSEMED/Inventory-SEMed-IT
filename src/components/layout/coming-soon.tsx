import { TopBar } from "@/components/layout/topbar";
import { Construction } from "lucide-react";

interface ComingSoonProps {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
}

export function ComingSoon({ title, subtitle, icon }: ComingSoonProps) {
  return (
    <div className="flex flex-col">
      <TopBar title={title} subtitle={subtitle} />
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-12 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-muted">
          {icon ?? <Construction className="h-7 w-7 text-muted-foreground" />}
        </div>
        <div>
          <p className="text-sm font-semibold text-foreground">กำลังพัฒนา</p>
          <p className="mt-1 text-xs text-muted-foreground">หน้านี้อยู่ระหว่างการพัฒนา จะเปิดใช้งานเร็วๆ นี้</p>
        </div>
      </div>
    </div>
  );
}
