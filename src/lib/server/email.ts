interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export async function sendMail(mail: Mail): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM ?? "Voxera Pathshala <no-reply@voxera.app>";
  if (!key) {
    console.info(`[email to ${mail.to}] ${mail.subject}\n${mail.text}`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: mail.to, subject: mail.subject, text: mail.text, html: mail.html }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Email failed (${res.status}).`);
}

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function actionEmail(opts: { name: string; intro: string; button: string; url: string; outro: string }) {
  const text = `Hi ${opts.name},\n\n${opts.intro}\n\n${opts.url}\n\n${opts.outro}\n\n— Voxera Pathshala`;
  const html = `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:480px;margin:0 auto;padding:32px 24px;color:#2a2118">
<p style="font-size:20px;font-weight:600;margin:0 0 24px">Voxera Pathshala</p>
<p>Hi ${escape(opts.name)},</p>
<p>${escape(opts.intro)}</p>
<p style="margin:28px 0"><a href="${escape(opts.url)}" style="background:#B85F06;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:600">${escape(opts.button)}</a></p>
<p style="color:#6b6157;font-size:14px">${escape(opts.outro)}</p>
</div>`;
  return { text, html };
}
