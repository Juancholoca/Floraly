import "server-only";

type Mail = { to: string; subject: string; text: string; html: string };

// Envía el mail por la API de Brevo (HTTPS). Se usa API y no SMTP porque Render
// bloquea los puertos SMTP en el plan gratuito.
// Devuelve true si se envió. Sin BREVO_API_KEY solo en desarrollo muestra el
// contenido en la terminal; en producción nunca imprime el enlace en los logs.
export async function sendMail(mail: Mail): Promise<boolean> {
  const apiKey = process.env.BREVO_API_KEY;
  const remitente = process.env.MAIL_FROM_EMAIL;

  if (!apiKey || !remitente) {
    if (process.env.NODE_ENV !== "production") {
      console.log(`[mail sin configurar] Para: ${mail.to}\n${mail.text}`);
    } else {
      console.error("Mail no enviado: faltan BREVO_API_KEY o MAIL_FROM_EMAIL.");
    }
    return false;
  }

  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      sender: { name: process.env.MAIL_FROM_NAME ?? "Floraly", email: remitente },
      to: [{ email: mail.to }],
      subject: mail.subject,
      textContent: mail.text,
      htmlContent: mail.html,
    }),
  });

  if (!response.ok) {
    throw new Error(`Brevo respondió ${response.status}: ${await response.text()}`);
  }
  return true;
}
