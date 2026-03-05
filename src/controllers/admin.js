const { format } = require('date-fns');
const { getMonthlySummary, getCategoryBreakdown, getProjection } = require('../services/reports');
const { findUserByPhone, getRecentTransactions } = require('../services/transactions');
const { formatCurrency } = require('../utils/formatter');
const { toCsv } = require('../utils/csv');

function normalizePhoneInput(phone) {
  return String(phone || '').trim().replace(/^whatsapp:/, '');
}

async function resolveUserByPhone(phone) {
  const normalized = normalizePhoneInput(phone);
  if (!normalized) {
    throw new Error('Telefone é obrigatório no formato +55...');
  }

  const user = await findUserByPhone(normalized);
  if (!user) {
    const err = new Error('Usuário não encontrado para o telefone informado.');
    err.status = 404;
    throw err;
  }

  return user;
}

async function getDashboard(req, res) {
  try {
    const user = await resolveUserByPhone(req.query.phone);
    const now = new Date();
    const summary = await getMonthlySummary(user.id, now.getMonth() + 1, now.getFullYear());
    const categories = await getCategoryBreakdown(user.id, now.getMonth() + 1, now.getFullYear());
    const projection = await getProjection(user.id);
    const transactions = await getRecentTransactions(user.id, 25);

    res.status(200).json({
      user: {
        id: user.id,
        name: user.name,
        phone: user.phone,
        plan: user.plan,
        onboarded: user.onboarded,
        monthly_goal: Number(user.monthly_goal || 0)
      },
      month_ref: format(now, 'yyyy-MM'),
      summary,
      categories,
      projection,
      recent_transactions: transactions
    });
  } catch (error) {
    const status = error.status || 400;
    res.status(status).json({ error: error.message });
  }
}

async function exportTransactionsCsv(req, res) {
  try {
    const user = await resolveUserByPhone(req.query.phone);

    if (user.plan !== 'pro') {
      return res.status(403).json({
        error: 'Exportação CSV disponível apenas no plano Pro. Faça upgrade para liberar.'
      });
    }

    const transactions = await getRecentTransactions(user.id, 1000);
    const rows = transactions.map((item) => ({
      id: item.id,
      data: item.transaction_date,
      tipo: item.type === 'income' ? 'Receita' : 'Despesa',
      valor: Number(item.amount).toFixed(2),
      categoria: item.category,
      descricao: item.description,
      mensagem_original: item.original_message || ''
    }));

    const csv = toCsv(rows);
    const fileName = `transacoes-${user.phone}-${format(new Date(), 'yyyyMMdd-HHmm')}.csv`;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.status(200).send(`\uFEFF${csv}`);
  } catch (error) {
    const status = error.status || 400;
    return res.status(status).json({ error: error.message });
  }
}

async function getQuickSummary(req, res) {
  try {
    const user = await resolveUserByPhone(req.query.phone);
    const now = new Date();
    const summary = await getMonthlySummary(user.id, now.getMonth() + 1, now.getFullYear());

    return res.status(200).json({
      text: [
        `📊 ${format(now, 'MM/yyyy')}`,
        `💰 Receitas: ${formatCurrency(summary.revenue)}`,
        `💸 Gastos: ${formatCurrency(summary.expense)}`,
        `✅ Saldo: ${formatCurrency(summary.balance)}`
      ].join('\n')
    });
  } catch (error) {
    const status = error.status || 400;
    return res.status(status).json({ error: error.message });
  }
}

module.exports = {
  getDashboard,
  exportTransactionsCsv,
  getQuickSummary
};
