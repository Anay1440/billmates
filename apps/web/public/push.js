self.addEventListener("push", (event) => {
  // Always show a generic alert, even if the browser provides no payload.
  event.waitUntil(
    self.registration.showNotification("BillMates", {
      body: "You have new activity in BillMates.",
      icon: "/icon-192.png",
    }),
  );
});
