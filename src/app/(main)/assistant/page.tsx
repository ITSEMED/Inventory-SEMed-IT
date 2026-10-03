import { TopBar } from "@/components/layout/topbar";
import { NxAssistant } from "@/components/assistant/nx-assistant";
import { nxFontVars } from "@/styles/nx-fonts";

export default function AssistantPage() {
  return (
    <div className="flex h-full flex-col">
      <TopBar title="ผู้ช่วย AI" subtitle="ถาม-ตอบเกี่ยวกับทรัพย์สิน IT" />
      <div className={`nxb-page px-4 md:px-6 ${nxFontVars}`}>
        <NxAssistant />
      </div>
    </div>
  );
}
