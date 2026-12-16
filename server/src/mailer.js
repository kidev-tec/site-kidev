import nodemailer from 'nodemailer';

const SUBJECT = 'Novo contato pelo site KIDEV';

// Headers nunca montados à mão: só campos estruturados p/ nodemailer (anti header-injection). Corpo texto puro.
export function buildMessage({ from, notifyTo, lead }) {
  return {
    from,
    to: notifyTo,
    replyTo: lead.email,
    subject: SUBJECT,
    text: `Nome: ${lead.nome}\nEmail: ${lead.email}\nServiço: ${lead.servico}\n\n${lead.mensagem}\n`,
  };
}

export function makeMailer({ smtp, notifyTo, createTransport = nodemailer.createTransport }) {
  let transport; // lazy: nada de rede/credencial tocado até o 1º envio
  return {
    async send(lead) {
      transport ??= createTransport({ host: smtp.host, port: smtp.port, auth: { user: smtp.user, pass: smtp.pass } });
      await transport.sendMail(buildMessage({ from: smtp.from, notifyTo, lead }));
    },
  };
}
