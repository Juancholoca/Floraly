import "server-only";

import nodemailer from "nodemailer";

type Mail = { to: string; subject: string; text: string; html: string };

// Devuelve true si el mail salió por SMTP. Si no hay SMTP configurado (por
// ejemplo en desarrollo), muestra el contenido en la terminal y devuelve false.
export async function sendMail(mail: Mail): Promise<boolean> {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) {
    console.log(`[mail sin configurar] Para: ${mail.to}\n${mail.text}`);
    return false;
  }

  const port = Number(process.env.SMTP_PORT ?? 465);
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  await transporter.sendMail({
    from: process.env.SMTP_FROM ?? `Floraly <${user}>`,
    ...mail,
  });
  return true;
}
