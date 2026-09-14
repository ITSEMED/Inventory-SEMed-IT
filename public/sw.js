// Service worker สำหรับ Web Push เท่านั้น — ไม่ใช่ PWA offline-cache ตั้งใจไม่ intercept fetch/cache
// อะไรเลยเพื่อไม่ให้มีความเสี่ยงเสิร์ฟหน้าเก่าค้าง (แอปนี้ต้องข้อมูลสดเสมอ) แค่ฟัง push event มา
// แสดง OS notification + จัดการคลิก

self.addEventListener("push", (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: "SEMed Nexus", body: event.data.text() };
  }
  const title = payload.title || "SEMed Nexus";
  const options = {
    body: payload.body || "",
    icon: "/semed-icon.png",
    badge: "/semed-icon.png",
    tag: payload.tag,
    data: { url: payload.url || "/" },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        // เบราว์เซอร์เปิดหน้านี้อยู่แล้ว (แท็บไหนก็ได้) — โฟกัสแล้วพาไป url แทนเปิดแท็บใหม่ซ้อน
        if ("focus" in client) {
          client.focus();
          if ("navigate" in client) client.navigate(url);
          return;
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    })
  );
});
