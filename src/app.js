const express = require('express');
const path = require('path');
const { validateTwilioSignature } = require('./middleware/twilioSignature');
const { twilioRateLimiter } = require('./middleware/rateLimit');
const { twilioWebhookHandler } = require('./webhooks/twilio');
const { registerAdminRoutes } = require('./routes/admin');

function createApp() {
  const app = express();

  app.use(express.urlencoded({ extended: false }));
  app.use(express.json());
  app.use(express.static(path.join(process.cwd(), 'public')));

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.post('/webhook/twilio', twilioRateLimiter, validateTwilioSignature, twilioWebhookHandler);
  registerAdminRoutes(app);

  return app;
}

module.exports = { createApp };
