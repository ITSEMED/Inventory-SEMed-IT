"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Unlink, Loader2 } from "lucide-react";
import { unlinkDevice } from "@/lib/actions/links";

export function UnlinkButton({ childAssetId, revalidatePath }: { childAssetId: number; revalidatePath: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const res = await unlinkDevice({ childAssetId, revalidatePaths: [revalidatePath] });
          if (res.ok) toast.success("ยกเลิกการผูกแล้ว");
          else toast.error(res.error ?? "เกิดข้อผิดพลาด");
        })
      }
      className="text-muted-foreground transition-colors hover:text-destructive disabled:opacity-50"
      title="ยกเลิกการผูก"
    >
      {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Unlink className="h-3.5 w-3.5" />}
    </button>
  );
}
