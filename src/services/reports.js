const { format, startOfMonth, endOfMonth, subDays } = require('date-fns');
const { getTransactionsByDateRange } = require('./transactions');

function groupByCategory(expenses) {
  const totals = {};
  expenses.forEach((row) => {
    totals[row.category] = (totals[row.category] || 0) + Number(row.amount);
  });
  return totals;
}

async function getMonthlySummary(userId, month, year) {
  const start = startOfMonth(new Date(year, month - 1, 1));
  const end = endOfMonth(start);
  const transactions = await getTransactionsByDateRange(
    userId,
    format(start, 'yyyy-MM-dd'),
    format(end, 'yyyy-MM-dd')
  );

  const revenue = transactions
    .filter((t) => t.type === 'income')
    .reduce((acc, t) => acc + Number(t.amount), 0);

  const expenseRows = transactions.filter((t) => t.type === 'expense');
  const expense = expenseRows.reduce((acc, t) => acc + Number(t.amount), 0);
  const balance = revenue - expense;

  const byCategory = groupByCategory(expenseRows);
  const topCategories = Object.entries(byCategory)
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 3);

  return { revenue, expense, balance, topCategories };
}

async function getCategoryBreakdown(userId, month, year) {
  const start = startOfMonth(new Date(year, month - 1, 1));
  const end = endOfMonth(start);
  const transactions = await getTransactionsByDateRange(
    userId,
    format(start, 'yyyy-MM-dd'),
    format(end, 'yyyy-MM-dd'),
    'expense'
  );

  const total = transactions.reduce((sum, row) => sum + Number(row.amount), 0);
  const byCategory = groupByCategory(transactions);

  return Object.entries(byCategory)
    .map(([category, amount]) => ({
      category,
      amount,
      percentage: total > 0 ? Number(((amount / total) * 100).toFixed(2)) : 0
    }))
    .sort((a, b) => b.amount - a.amount);
}

async function getProjection(userId) {
  const today = new Date();
  const periodStart = subDays(today, 30);

  const recent = await getTransactionsByDateRange(
    userId,
    format(periodStart, 'yyyy-MM-dd'),
    format(today, 'yyyy-MM-dd')
  );

  const days = 30;
  const dailyRevenue = recent
    .filter((t) => t.type === 'income')
    .reduce((acc, t) => acc + Number(t.amount), 0) / days;

  const dailyExpense = recent
    .filter((t) => t.type === 'expense')
    .reduce((acc, t) => acc + Number(t.amount), 0) / days;

  const monthStart = startOfMonth(today);
  const monthEnd = endOfMonth(today);
  const elapsedDays = Math.max(1, Math.floor((today - monthStart) / (1000 * 60 * 60 * 24)) + 1);
  const totalDays = Math.floor((monthEnd - monthStart) / (1000 * 60 * 60 * 24)) + 1;
  const remainingDays = Math.max(0, totalDays - elapsedDays);

  const currentMonth = await getTransactionsByDateRange(
    userId,
    format(monthStart, 'yyyy-MM-dd'),
    format(today, 'yyyy-MM-dd')
  );

  const currentRevenue = currentMonth
    .filter((t) => t.type === 'income')
    .reduce((acc, t) => acc + Number(t.amount), 0);

  const currentExpense = currentMonth
    .filter((t) => t.type === 'expense')
    .reduce((acc, t) => acc + Number(t.amount), 0);

  const projectedRevenue = currentRevenue + (dailyRevenue * remainingDays);
  const projectedExpense = currentExpense + (dailyExpense * remainingDays);
  const projectedBalance = projectedRevenue - projectedExpense;

  return {
    currentRevenue,
    currentExpense,
    projectedRevenue,
    projectedExpense,
    projectedBalance,
    remainingDays
  };
}

module.exports = {
  getMonthlySummary,
  getCategoryBreakdown,
  getProjection
};
