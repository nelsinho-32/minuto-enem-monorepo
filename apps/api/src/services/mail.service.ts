export interface SendMailOptions {
  to: string;
  subject: string;
  html: string;
  text: string;
}

class MailService {
  private get apiKey(): string | undefined {
    const key = process.env.RESEND_API_KEY?.trim();
    return key || undefined;
  }

  private get fromAddress(): string {
    return (
      process.env.MAIL_FROM?.trim() ||
      "Minuto ENEM <nao-responda@minutoenem.com.br>"
    );
  }

  public isExternalProviderConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  async sendMail(options: SendMailOptions): Promise<{ delivered: boolean }> {
    if (this.apiKey) {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: this.fromAddress,
          to: [options.to],
          subject: options.subject,
          html: options.html,
          text: options.text,
        }),
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => "");
        console.warn(
          `[MailService] Falha no provedor de e-mail (${response.status}): ${errBody}`
        );
        return { delivered: false };
      }

      return { delivered: true };
    }

    if (process.env.NODE_ENV !== "test") {
      console.info(
        `📧 [MailService Fallback Local] Para: ${options.to} | Assunto: ${options.subject}\n${options.text}`
      );
    }

    return { delivered: false };
  }

  async sendPasswordResetCode(params: {
    to: string;
    name: string;
    code: string;
    expiresInMinutes: number;
  }) {
    const subject = "Código de recuperação de senha — Minuto ENEM";
    const text = `Olá, ${params.name}!\n\nSeu código para redefinir a senha no Minuto ENEM é: ${params.code}\nEste código expira em ${params.expiresInMinutes} minutos.\n\nSe você não solicitou a redefinição, ignore esta mensagem.`;
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #E2E8F0; border-radius: 14px;">
        <h2 style="color: #0F172A; margin-top: 0;">Recuperação de Senha — Minuto ENEM</h2>
        <p style="color: #334155; font-size: 15px;">Olá, <strong>${params.name}</strong>!</p>
        <p style="color: #334155; font-size: 15px;">Utilize o código de 6 dígitos abaixo para criar uma nova senha:</p>
        <div style="background: #F0F9FF; border: 1px solid #BAE6FD; border-radius: 10px; padding: 16px; text-align: center; margin: 20px 0;">
          <span style="font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #0284C7;">${params.code}</span>
        </div>
        <p style="color: #64748B; font-size: 13px;">Este código expira em ${params.expiresInMinutes} minutos. Se você não solicitou esta alteração, nenhuma ação é necessária.</p>
      </div>
    `;
    return this.sendMail({ to: params.to, subject, html, text });
  }

  async sendEmailVerificationCode(params: {
    to: string;
    name: string;
    code: string;
    expiresInMinutes: number;
  }) {
    const subject = "Confirme seu e-mail — Minuto ENEM";
    const text = `Olá, ${params.name}!\n\nSeu código de verificação de e-mail no Minuto ENEM é: ${params.code}\nEste código expira em ${params.expiresInMinutes} minutos.`;
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #E2E8F0; border-radius: 14px;">
        <h2 style="color: #0F172A; margin-top: 0;">Verificação de E-mail — Minuto ENEM</h2>
        <p style="color: #334155; font-size: 15px;">Olá, <strong>${params.name}</strong>!</p>
        <p style="color: #334155; font-size: 15px;">Confirme seu endereço de e-mail inserindo o código abaixo no aplicativo:</p>
        <div style="background: #F0FDF4; border: 1px solid #BBF7D0; border-radius: 10px; padding: 16px; text-align: center; margin: 20px 0;">
          <span style="font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #16A34A;">${params.code}</span>
        </div>
        <p style="color: #64748B; font-size: 13px;">Este código expira em ${params.expiresInMinutes} minutos.</p>
      </div>
    `;
    return this.sendMail({ to: params.to, subject, html, text });
  }
}

export const mailService = new MailService();
