const { format } = require('date-fns');
const { ptBR } = require('date-fns/locale');

function formatCurrency(value) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  }).format(Number(value || 0));
}

function formatDateLabel(date) {
  return format(new Date(date), "d 'de' MMMM", { locale: ptBR });
}

function formatMonthlySummary({ revenue, expense, balance, topCategories, monthlyGoal }) {
  const goalPct = monthlyGoal > 0 ? Math.min(100, Math.round((revenue / monthlyGoal) * 100)) : null;
  const top = topCategories.length
    ? `${topCategories[0].category} (${formatCurrency(topCategories[0].amount)})`
    : 'Sem gastos relevantes';

  let text = [
    '📊 Resumo do mês:',
    `💰 Receitas: ${formatCurrency(revenue)}`,
    `💸 Gastos: ${formatCurrency(expense)}`,
    `✅ Saldo: ${formatCurrency(balance)}`,
    `Maior gasto: ${top}`
  ].join('\n');

  if (goalPct !== null) {
    text += `\n🎯 Meta: ${formatCurrency(monthlyGoal)} (${goalPct}%)`;
  }

  return text;
}

function formatTransactionConfirmation(transaction) {
  const icon = transaction.type === 'income' ? '💰' : '💸';
  return [
    'Confere esse lançamento?',
    `${icon} ${formatCurrency(transaction.amount)} — ${transaction.category}`,
    `📝 ${transaction.description}`,
    `📅 ${formatDateLabel(transaction.date)}`,
    '',
    'Responda com: *sim* para salvar ou *não* para cancelar.'
  ].join('\n');
}

module.exports = {
  formatCurrency,
  formatDateLabel,
  formatMonthlySummary,
  formatTransactionConfirmation
};
