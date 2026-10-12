import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ageLabel, filterIdeas, isHotIdea, isVoteClosed, sortIdeas, supportersByDepartment, type IdeaView } from "./idea-view.pure";

function idea(p: Partial<IdeaView> & { id: number }, supporters = 0): IdeaView {
  return {
    ideaNo: `II-20261001-${String(p.id).padStart(4, "0")}`, trackToken: null, title: `ไอเดีย ${p.id}`, systemTag: "his", reporterName: "ผู้เสนอ",
    department: null, status: "new", published: false, description: "", frequency: null, workaround: null, rejectionReason: null, decidedAt: null,
    createdAt: `2026-10-${String(p.id).padStart(2, "0")}T02:00:00.000Z`, ageDays: 0, projectId: null, projectName: null,
    supporters: Array.from({ length: supporters }, (_, k) => ({ id: k + 1, name: `คน ${k}`, department: k % 2 ? "พยาบาล" : "แพทย์", createdAt: "2026-10-01T00:00:00.000Z" })),
    ...p,
  };
}

describe("isHotIdea", () => {
  it("เน้นเมื่อถึงเกณฑ์และยังไม่ปิดเรื่อง", () => {
    assert.deepEqual(isHotIdea(idea({ id: 1 }, 5)), true);
    assert.deepEqual(isHotIdea(idea({ id: 1, status: "parked" }, 6)), true);
    assert.deepEqual(isHotIdea(idea({ id: 1 }, 4)), false);
  });
  it("ไม่เน้นใบที่ปิดเรื่องแล้ว", () => {
    assert.deepEqual(isHotIdea(idea({ id: 1, status: "promoted" }, 9)), false);
    assert.deepEqual(isHotIdea(idea({ id: 1, status: "rejected" }, 9)), false);
  });
});

describe("isVoteClosed", () => {
  it("ยังไม่เผยแพร่และยังไม่มีคนกด = ยังไม่เปิดให้กด", () => {
    assert.deepEqual(isVoteClosed(idea({ id: 1 })), true);
    assert.deepEqual(isVoteClosed(idea({ id: 1, published: true })), false);
    assert.deepEqual(isVoteClosed(idea({ id: 1 }, 2)), false);
    assert.deepEqual(isVoteClosed(idea({ id: 1, status: "rejected" })), false);
  });
});

describe("sortIdeas", () => {
  const list = [
    idea({ id: 1, status: "rejected" }, 9),
    idea({ id: 2, status: "parked" }, 6),
    idea({ id: 3, status: "new" }, 0),
    idea({ id: 4, status: "reviewing" }, 12),
    idea({ id: 5, status: "new" }, 0),
    idea({ id: 6, status: "promoted" }, 3),
  ];
  it("ควรหยิบก่อน: รอตัดสิน (คนเจอมากก่อน แล้วใบเก่าก่อน) → พักไว้ → ปิดเรื่อง", () => {
    assert.deepEqual(sortIdeas(list, "pri").map((i) => i.id), [4, 3, 5, 2, 1, 6]);
  });
  it("เรียงตามวันที่เสนอ และไม่แก้อาร์เรย์เดิม", () => {
    assert.deepEqual(sortIdeas(list, "new").map((i) => i.id), [6, 5, 4, 3, 2, 1]);
    assert.deepEqual(sortIdeas(list, "old").map((i) => i.id), [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(list[0].id, 1);
  });
  it("คนเจอเยอะสุดก่อน", () => {
    assert.deepEqual(sortIdeas(list, "n").map((i) => i.id).slice(0, 3), [4, 1, 2]);
  });
});

describe("filterIdeas", () => {
  const list = [
    idea({ id: 1, status: "new", systemTag: "his", published: true, title: "ค้นคนไข้ด้วยเบอร์โทร", department: "แพทย์" }),
    idea({ id: 2, status: "parked", systemTag: "crm", title: "ส่ง SMS เตือนนัด" }),
    idea({ id: 3, status: "new", systemTag: "other", title: "จองห้องประชุม" }),
  ];
  const all = { q: "", status: "all", tag: "", pub: "" } as const;
  it("กรองสถานะ ระบบ การเผยแพร่ และคำค้น", () => {
    assert.deepEqual(filterIdeas(list, { ...all, status: "new" }).map((i) => i.id), [1, 3]);
    assert.deepEqual(filterIdeas(list, { ...all, tag: "crm" }).map((i) => i.id), [2]);
    assert.deepEqual(filterIdeas(list, { ...all, pub: "y" }).map((i) => i.id), [1]);
    assert.deepEqual(filterIdeas(list, { ...all, pub: "n" }).map((i) => i.id), [2, 3]);
    assert.deepEqual(filterIdeas(list, { ...all, q: " sms " }).map((i) => i.id), [2]);
    assert.deepEqual(filterIdeas(list, { ...all, q: "แพทย์" }).map((i) => i.id), [1]);
    assert.deepEqual(filterIdeas(list, { ...all, q: "0003" }).map((i) => i.id), [3]);
  });
});

describe("supportersByDepartment", () => {
  it("นับตามแผนก เรียงมากไปน้อย", () => {
    assert.deepEqual(supportersByDepartment(idea({ id: 1 }, 5).supporters), [{ department: "แพทย์", count: 3 }, { department: "พยาบาล", count: 2 }]);
  });
  it("ไม่มีแผนก = ไม่ระบุแผนก", () => {
    assert.deepEqual(supportersByDepartment([{ id: 1, name: "ก", department: null, createdAt: "" }]), [{ department: "ไม่ระบุแผนก", count: 1 }]);
  });
});

describe("ageLabel", () => {
  it("บอกอายุของใบ", () => {
    assert.deepEqual(ageLabel(0), "วันนี้");
    assert.deepEqual(ageLabel(1), "เมื่อวาน");
    assert.deepEqual(ageLabel(14), "14 วันที่แล้ว");
  });
});
