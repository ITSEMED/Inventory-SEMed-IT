"use client";

import { useEffect, useRef } from "react";
import { useUrlState } from "@/lib/use-url-state";
import { serializeBuilderState, parseBuilderState, builderStateSignature, type BuilderUrlState } from "./report-url-state";

/**
 * ซิงก์สถานะเฉพาะของ Report Builder กับ URL — เดินตามแพทเทิร์นเดียวกับ DataTableUrlSync
 * (useSearchParams ต้องมี Suspense ครอบ ไม่งั้น next build ล้ม — ครอบไว้ที่นี่ทีเดียว)
 */
export function ReportUrlSync({
  state, onRestore,
}: {
  state: BuilderUrlState;
  onRestore: (s: BuilderUrlState) => void;
}) {
  const { params, set } = useUrlState();
  const restored = useRef(false);
  const lastPushed = useRef<string | null>(null);

  const urlSig = builderStateSignature(parseBuilderState(params));
  const stateSig = builderStateSignature(state);

  useEffect(() => {
    if (!restored.current) {
      restored.current = true;
      if (urlSig) onRestore(parseBuilderState(params));
      return;
    }
    if (urlSig !== stateSig && urlSig !== lastPushed.current) {
      onRestore(parseBuilderState(params));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlSig]);

  useEffect(() => {
    if (!restored.current) return;
    if (stateSig === urlSig) return;
    lastPushed.current = stateSig;
    set(serializeBuilderState(state), "replace");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stateSig]);

  return null;
}
