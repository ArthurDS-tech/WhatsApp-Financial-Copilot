const cron = require('node-cron');
const { format, startOfMonth, subMonths, startOfWeek } = require('date-fns');
const { ptBR } = require('date-fns/locale');
const { supabase } = require('../config/supabase');
const { getOnboardedUsers, getTransactionsByDateRange } = require('../services/transactions');
const { getMonthlySummary } = require('../services/reports');
const { sendMessage } = require('../services/twilio');
const { formatCurrency } = require('../utils/formatter');

async function hasRecentAlert(userId, alertType, fromDate) {
  const { data, error } = await supabase
    .from('alerts_sent')
    .select('id')
    .eq('user_id', userId)
    .eq('alert_type', alertType)
    .gte('sent_at', fromDate)
    .limit(1);

  if (error) throw new Error(`Erro ao checar alertas: ${error.message}`);
  return (data || []).length > 0;
}

async function markAlertSent(userId, alertType) {
  const { error } = await supabase.from('alerts_sent').insert({ user_id: userId, alert_type: alertType });
  if (error) throw new Error(`Erro ao gravar alerta enviado: ${error.message}`);
}

function sumByCategory(rows) {
  return rows.reduce((acc, row) => {
    acc[row.category] = (acc[row.category] || 0) + Number(row.amount);
    return acc;
  }, {});
}

async function checkCategorySpike(user) {
  const now = new Date();
  const currentStart = startOfMonth(now);
  const historyStart = startOfMonth(subMonths(now, 3));

  const expenses = await getTransactionsByDateRange(
    user.id,
    format(historyStart, 'yyyy-MM-dd'),
    format(now, 'yyyy-MM-dd'),
    'expense'
  );

  if (!expenses.length) return;

  const currentMonthRows = expenses.filter((row) => new Date(row.transaction_date) >= currentStart);
  const prevRows = expenses.filter((row) => new Date(row.transaction_date) < currentStart);

  const currentTotals = sumByCategory(currentMonthRows);
  const prevTotals = sumByCategory(prevRows);

  for (const [category, currentTotal] of Object.entries(currentTotals)) {
    const avgPrev = (prevTotals[category] || 0) / 3;
    if (avgPrev <= 0) continue;

    if (currentTotal >= avgPrev * 1.2) {
      const pct = Math.round(((currentTotal - avgPrev) / avgPrev) * 100);
      const alertType = `category_spike_${category}_${format(now, 'yyyyMM')}`;
      const alreadySent = await hasRecentAlert(user.id, alertType, format(currentStart, "yyyy-MM-dd'T'00:00:00XXX"));
      if (alreadySent) continue;

      await sendMessage(
        user.phone,
        `⚠️ Atenção! Seus gastos com ${category} estão ${pct}% acima da média recente.\nMédia: ${formatCurrency(avgPrev)} | Mês atual: ${formatCurrency(currentTotal)}.`
      );
      await markAlertSent(user.id, alertType);
    }
  }
}

async function checkDasReminder(user) {
  const now = new Date();
  if (now.getDate() !== 18) return;

  const alertType = `das_reminder_${format(now, 'yyyyMM')}`;
  const alreadySent = await hasRecentAlert(user.id, alertType, format(startOfMonth(now), "yyyy-MM-dd'T'00:00:00XXX"));
  if (alreadySent) return;

  await sendMessage(
    user.phone,
    '📅 Lembrete: o vencimento do DAS MEI está próximo. Se ainda não pagou, vale programar hoje para não perder prazo.'
  );
  await markAlertSent(user.id, alertType);
}

async function sendWeeklySummary(user) {
  const now = new Date();
  if (now.getDay() !== 1) return;

  const weekStart = startOfWeek(now, { weekStartsOn: 1, locale: ptBR });
  const alertType = `weekly_summary_${format(weekStart, 'yyyyMMdd')}`;
  const alreadySent = await hasRecentAlert(user.id, alertType, format(weekStart, "yyyy-MM-dd'T'00:00:00XXX"));
  if (alreadySent) return;

  const monthSummary = await getMonthlySummary(user.id, now.getMonth() + 1, now.getFullYear());
  await sendMessage(
    user.phone,
    `📊 Resumo semanal:\nReceitas no mês: ${formatCurrency(monthSummary.revenue)}\nGastos no mês: ${formatCurrency(monthSummary.expense)}\nSaldo: ${formatCurrency(monthSummary.balance)}`
  );
  await markAlertSent(user.id, alertType);
}

async function runAlertsJob() {
  try {
    const users = await getOnboardedUsers();

    for (const user of users) {
      await checkCategorySpike(user);
      await checkDasReminder(user);
      await sendWeeklySummary(user);
    }
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') {
      console.error('Erro no job de alertas:', error.message);
    }
  }
}

function startAlertsJob() {
  cron.schedule('0 20 * * *', runAlertsJob, {
    timezone: process.env.TZ || 'America/Sao_Paulo'
  });
}

module.exports = { startAlertsJob, runAlertsJob };
