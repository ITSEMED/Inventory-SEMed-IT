import { TopBar } from "@/components/layout/topbar";
import { AssistantChat } from "./chat";

export default function AssistantPage() {
  return (
    <div className="flex h-full flex-col">
      <TopBar title="ผู้ช่วย AI" subtitle="ถาม-ตอบเกี่ยวกับทรัพย์สิน IT" />
      <AssistantChat />
    </div>
  );
}
