"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Unlink, Loader2 } from "lucide-react";
import { unlinkDevice } from "@/lib/actions/links";

export function UnlinkButton({ childAssetId, revalidatePath }: { childAssetId: number; revalidatePath: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button" className="nxai-btn sm" disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const res = await unlinkDevice({ childAssetId, revalidatePaths: [revalidatePath] });
          if (res.ok) toast.success("ยกเลิกการผูกแล้ว");
          else toast.error(res.error ?? "เกิดข้อผิดพลาด");
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Unlink aria-hidden="true" />}ยกเลิกการผูก
    </button>
  );
}
