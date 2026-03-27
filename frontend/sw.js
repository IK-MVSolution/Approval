// 🟢 Push Notification จาก Server
self.addEventListener("push", function (event) {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "NHK Notification", message: event.data.text() };
  }

  const title = data.title || "NHK Notification";
  const message = data.message || "มีการแจ้งเตือนใหม่ในระบบ NHK SPRING";

  event.waitUntil(
    self.registration.showNotification(title, {
      body: message,
      icon: "/login-illustration.png", // ✅ ใช้ภาพจาก public folder
      badge: "/login-illustration.png",
      vibrate: [200, 100, 200],
    })
  );
});

// 🟢 เมื่อคลิก Notification
self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  event.waitUntil(self.clients.openWindow("/dashboard"));
});

// 🟢 เมื่อได้รับข้อความจากหน้าเว็บ (ใช้ตอนทดสอบใน Console)
self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || !data.title) return;

  console.log("📩 Message received from page:", data);

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.message,
      icon: "/login-illustration.png", // ✅ ใช้ภาพเดียวกัน
      badge: "/login-illustration.png",
      vibrate: [200, 100, 200],
    })
  );
});
