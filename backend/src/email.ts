import nodemailer, { type SendMailOptions } from 'nodemailer'

export function criarMensagemBoasVindas(destinatario: string): SendMailOptions {
  return {
    to: destinatario,
    subject: 'Conta criada no VERIFICA.PT',
    text: 'A tua conta no VERIFICA.PT foi criada com sucesso. Já podes iniciar sessão e utilizar a plataforma.',
    html: '<p>A tua conta no VERIFICA.PT foi criada com sucesso.</p><p>Já podes iniciar sessão e utilizar a plataforma.</p>'
  }
}

export async function enviarEmailBoasVindas(destinatario: string): Promise<void> {
  const host = process.env.SMTP_HOST?.trim()
  const user = process.env.SMTP_USER?.trim()
  const password = process.env.SMTP_PASS
  const port = Number(process.env.SMTP_PORT?.trim() || 465)
  const from = process.env.SMTP_FROM?.trim() || user

  if (!host || !user || !password || !from || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Configuração SMTP incompleta. Define SMTP_HOST, SMTP_USER, SMTP_PASS e uma porta SMTP válida no backend/.env.')
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass: password },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000
  })

  await transporter.sendMail({
    from: { name: 'VERIFICA.PT', address: from },
    ...criarMensagemBoasVindas(destinatario)
  })
}
