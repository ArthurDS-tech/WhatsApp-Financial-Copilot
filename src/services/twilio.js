const twilio = require('twilio');

const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);

async function sendMessage(to, body) {
  return client.messages.create({
    from: process.env.TWILIO_WHATSAPP_NUMBER,
    to: `whatsapp:${to.replace(/^whatsapp:/, '')}`,
    body
  });
}

async function sendList(to, header, items) {
  const body = [header, ...items.map((item) => `• ${item}`)].join('\n');
  return sendMessage(to, body);
}

async function sendTemplate(to, templateSid, variables = {}) {
  return client.messages.create({
    from: process.env.TWILIO_WHATSAPP_NUMBER,
    to: `whatsapp:${to.replace(/^whatsapp:/, '')}`,
    contentSid: templateSid,
    contentVariables: JSON.stringify(variables)
  });
}

module.exports = {
  sendMessage,
  sendList,
  sendTemplate
};
