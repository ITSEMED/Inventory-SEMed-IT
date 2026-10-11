/**
 * ตัวกรองของหน้า /logs ที่ทั้ง server (page.tsx) และ client (logs-view.tsx) ใช้ร่วมกัน
 * ต้องอยู่ไฟล์ธรรมดา — ค่าที่ export จากไฟล์ "use client" แล้วเรียกฝั่ง server จะพังตอนรันจริง (tsc/test ไม่ฟ้อง)
 */

/** ตัวกรองการกระทำใน URL — "login" ไม่ใช่ action จริง: คือแถว entity login_fail (เก็บด้วย action view) แยกออกมาเป็นชิ้นของตัวเอง */
export type LogActionFilter = "all" | "create" | "update" | "delete" | "view" | "login";

export const LOGIN_FAIL_ENTITY = "login_fail";
