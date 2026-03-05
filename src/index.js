require('dotenv').config();
const { validateEnv } = require('./config/env');
const { createApp } = require('./app');
const { startAlertsJob } = require('./jobs/alerts');

validateEnv();

const app = createApp();
const port = Number(process.env.PORT || 3000);

app.listen(port, () => {
  if (process.env.NODE_ENV !== 'production') {
    console.log(`Servidor iniciado na porta ${port}`);
  }
});

if (process.env.NODE_ENV !== 'test') {
  startAlertsJob();
}
