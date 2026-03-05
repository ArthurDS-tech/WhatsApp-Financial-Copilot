const twilio = require('twilio');

function getRequestUrl(req) {
  if (process.env.APP_BASE_URL) {
    return `${process.env.APP_BASE_URL}${req.originalUrl}`;
  }

  const protocol = req.headers['x-forwarded-proto'] || req.protocol;
  const host = req.headers['x-forwarded-host'] || req.get('host');
  return `${protocol}://${host}${req.originalUrl}`;
}

function validateTwilioSignature(req, res, next) {
  if (process.env.TWILIO_VALIDATE_SIGNATURE === 'false' || process.env.NODE_ENV === 'test') {
    return next();
  }

  const signature = req.headers['x-twilio-signature'];
  if (!signature) {
    return res.status(403).json({ error: 'Assinatura Twilio ausente.' });
  }

  const isValid = twilio.validateRequest(
    process.env.TWILIO_AUTH_TOKEN,
    signature,
    getRequestUrl(req),
    req.body
  );

  if (!isValid) {
    return res.status(403).json({ error: 'Assinatura Twilio inválida.' });
  }

  return next();
}

module.exports = { validateTwilioSignature };
