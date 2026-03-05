const rateLimit = require('express-rate-limit');
const { normalizePhone } = require('../utils/parser');

const twilioRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const from = req.body?.From || req.query?.From;
    return normalizePhone(from) || req.ip;
  },
  message: 'Limite de mensagens por minuto atingido. Tente novamente em instantes.'
});

module.exports = { twilioRateLimiter };
