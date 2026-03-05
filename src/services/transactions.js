const { startOfMonth, endOfMonth, format } = require('date-fns');
const { supabase } = require('../config/supabase');
const { sanitizeText, parseBrazilianNumber } = require('../utils/parser');

async function findOrCreateUser(phone) {
  const safePhone = sanitizeText(phone);

  const { data: existing, error: findError } = await supabase
    .from('users')
    .select('*')
    .eq('phone', safePhone)
    .maybeSingle();

  if (findError) throw new Error(`Erro ao buscar usuário: ${findError.message}`);
  if (existing) return existing;

  const { data, error } = await supabase
    .from('users')
    .insert({ phone: safePhone, onboarded: false })
    .select('*')
    .single();

  if (error) throw new Error(`Erro ao criar usuário: ${error.message}`);
  return data;
}

async function updateUser(userId, updates) {
  const payload = { ...updates };
  if (payload.name) payload.name = sanitizeText(payload.name);
  if (payload.monthly_goal !== undefined) payload.monthly_goal = parseBrazilianNumber(payload.monthly_goal) ?? 0;

  const { data, error } = await supabase
    .from('users')
    .update(payload)
    .eq('id', userId)
    .select('*')
    .single();

  if (error) throw new Error(`Erro ao atualizar usuário: ${error.message}`);
  return data;
}

async function getConversationContext(userId) {
  const { data, error } = await supabase
    .from('conversation_context')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw new Error(`Erro ao carregar contexto: ${error.message}`);
  if (data) return data;

  const { data: created, error: createError } = await supabase
    .from('conversation_context')
    .insert({ user_id: userId, messages: [], pending_action: null })
    .select('*')
    .single();

  if (createError) throw new Error(`Erro ao criar contexto: ${createError.message}`);
  return created;
}

async function saveConversationContext(userId, { messages, pendingAction }) {
  const { error } = await supabase
    .from('conversation_context')
    .update({ messages, pending_action: pendingAction, updated_at: new Date().toISOString() })
    .eq('user_id', userId);

  if (error) throw new Error(`Erro ao salvar contexto: ${error.message}`);
}

async function createTransaction(userId, transaction, originalMessage) {
  const payload = {
    user_id: userId,
    type: sanitizeText(transaction.type),
    amount: parseBrazilianNumber(transaction.amount),
    description: sanitizeText(transaction.description),
    category: sanitizeText(transaction.category || 'Outros'),
    original_message: sanitizeText(originalMessage),
    transaction_date: transaction.date || format(new Date(), 'yyyy-MM-dd')
  };

  if (!payload.amount || payload.amount <= 0) {
    throw new Error('Valor da transação inválido.');
  }

  const { data, error } = await supabase
    .from('transactions')
    .insert(payload)
    .select('*')
    .single();

  if (error) throw new Error(`Erro ao salvar transação: ${error.message}`);
  return data;
}

async function getMonthlyTransactionCount(userId, date = new Date()) {
  const from = format(startOfMonth(date), 'yyyy-MM-dd');
  const to = format(endOfMonth(date), 'yyyy-MM-dd');

  const { count, error } = await supabase
    .from('transactions')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('transaction_date', from)
    .lte('transaction_date', to);

  if (error) throw new Error(`Erro ao contar transações: ${error.message}`);
  return count || 0;
}

async function getTransactionsByDateRange(userId, from, to, type = null) {
  let query = supabase
    .from('transactions')
    .select('*')
    .eq('user_id', userId)
    .gte('transaction_date', from)
    .lte('transaction_date', to)
    .order('transaction_date', { ascending: true });

  if (type) query = query.eq('type', type);

  const { data, error } = await query;
  if (error) throw new Error(`Erro ao listar transações: ${error.message}`);
  return data || [];
}

async function getOnboardedUsers() {
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('onboarded', true);

  if (error) throw new Error(`Erro ao buscar usuários onboarded: ${error.message}`);
  return data || [];
}

async function getRecentTransactions(userId, limit = 20) {
  const { data, error } = await supabase
    .from('transactions')
    .select('*')
    .eq('user_id', userId)
    .order('transaction_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw new Error(`Erro ao buscar transações recentes: ${error.message}`);
  return data || [];
}

async function findUserByPhone(phone) {
  const safePhone = sanitizeText(phone);
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('phone', safePhone)
    .maybeSingle();

  if (error) throw new Error(`Erro ao buscar usuário por telefone: ${error.message}`);
  return data;
}

module.exports = {
  findOrCreateUser,
  findUserByPhone,
  updateUser,
  getConversationContext,
  saveConversationContext,
  createTransaction,
  getMonthlyTransactionCount,
  getTransactionsByDateRange,
  getOnboardedUsers,
  getRecentTransactions
};
