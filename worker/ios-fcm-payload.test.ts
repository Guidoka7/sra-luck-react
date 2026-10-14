import { describe, expect, it } from "vitest";
import { montarMensagemFCM } from "./android-fcm-sender";

describe("Firebase Cloud Messaging iPhone / APNs", () => {
  const payload = {
    title: "Agenda — procedimento e cobrança",
    body: "Consulta: dados financeiros e médicos privados.",
    url: "/agenda",
    notificationId: "notificacao-123",
  };

  it("não revela dados sensíveis na notificação exibida no iPhone", () => {
    const envelope = montarMensagemFCM("ios", "token-fcm-exemplo", payload);
    expect(envelope.message.notification).toEqual({
      title: "Sra. Luck",
      body: "Você tem um novo aviso. Abra o aplicativo para conferir.",
    });
    expect(JSON.stringify(envelope.message.notification)).not.toContain("financeiros");
    expect(JSON.stringify(envelope.message.notification)).not.toContain("procedimento");
    expect(envelope.message).toHaveProperty("apns");
    expect(envelope.message).not.toHaveProperty("android");
    expect(envelope.message.data.url).toBe("/agenda");
  });

  it("mantém Android no canal original sem APNs", () => {
    const envelope = montarMensagemFCM("android", "token-fcm-exemplo", payload);
    expect(envelope.message.notification.title).toBe(payload.title);
    expect(envelope.message.notification.body).toBe(payload.body);
    expect(envelope.message).toHaveProperty("android");
    expect(envelope.message).not.toHaveProperty("apns");
  });
});
