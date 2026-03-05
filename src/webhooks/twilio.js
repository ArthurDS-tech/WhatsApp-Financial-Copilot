const { format } = require('date-fns');
const {
  findOrCreateUser,
  updateUser,
  getConversationContext,
  saveConversationContext,
  createTransaction,
  getMonthlyTransactionCount,
  getTransactionsByDateRange
} = require('../services/transactions');
const { processMessage } = require('../services/ai');
const { sendMessage } = require('../services/twilio');
const { getMonthlySummary, getCategoryBreakdown, getProjection } = require('../services/reports');
const {
  formatCurrency,
  formatMonthlySummary,
  formatTransactionConfirmation,
  formatDateLabel
} = require('../utils/formatter');
const { normalizePhone, sanitizeText, parseBrazilianNumber } = require('../utils/parser');
const { enforcePlanLimit } = require('../middleware/limits');
const { trackEvent } = require('../services/analytics');

function appendHistory(messages, role, text) {
  const next = [...(messages || []), { role, text, at: new Date().toISOString() }];
  return next.slice(-20);
}

function isYes(text) {
  return ['sim', 's', 'confirmo', 'ok', 'pode'].includes(String(text).trim().toLowerCase());
}

function isNo(text) {
  return ['nao', 'não', 'n', 'cancela', 'cancelar'].includes(String(text).trim().toLowerCase());
}

async function handleOnboarding(user, context, message, phone) {
  const step = context.pending_action?.step;

  if (!step) {
    await saveConversationContext(user.id, {
      messages: appendHistory(context.messages, 'assistant', 'onboarding_start'),
      pendingAction: { type: 'onboarding', step: 'name' }
    });

    await sendMessage(
      phone,
      'Olá! 👋 Sou o CoPiloto, seu assistente financeiro no WhatsApp!\n\nVou te ajudar a controlar as finanças do seu negócio de forma simples.\n\nPara começar, qual é o seu nome?'
    );
    return;
  }

  if (step === 'name') {
    const updated = await updateUser(user.id, { name: sanitizeText(message) });
    await saveConversationContext(user.id, {
      messages: appendHistory(context.messages, 'assistant', 'onboarding_goal'),
      pendingAction: { type: 'onboarding', step: 'goal' }
    });

    await sendMessage(
      phone,
      `Boa, ${updated.name}! 🎉 Último passo: qual é sua meta de faturamento mensal?\n(Ex: 5000, 8000, 10000)\n\nSe não tiver uma meta agora, manda 0.`
    );
    return;
  }

  if (step === 'goal') {
    const goal = parseBrazilianNumber(message) ?? 0;
    const updated = await updateUser(user.id, { monthly_goal: goal, onboarded: true });

    await saveConversationContext(user.id, {
      messages: appendHistory(context.messages, 'assistant', 'onboarding_done'),
      pendingAction: null
    });

    await sendMessage(
      phone,
      `Perfeito! Meta: ${formatCurrency(updated.monthly_goal)}/mês ✅\n\nAgora é só usar!\n💸 "Gastei R$150 em material"\n💰 "Recebi R$2.000 de cliente"\n📊 "Como estou esse mês?"`
    );
  }
}

async function handlePendingConfirmation(user, context, message, phone) {
  const pending = context.pending_action;

  if (isNo(message)) {
    await saveConversationContext(user.id, {
      messages: appendHistory(context.messages, 'assistant', 'transacao_cancelada'),
      pendingAction: null
    });
    await sendMessage(phone, 'Beleza, lançamento cancelado. Se quiser, me manda de novo com os detalhes.');
    return true;
  }

  if (!isYes(message)) {
    await sendMessage(phone, 'Responda com *sim* para salvar ou *não* para cancelar esse lançamento.');
    return true;
  }

  const count = await getMonthlyTransactionCount(user.id);
  const planCheck = enforcePlanLimit(user, count);
  if (!planCheck.allowed) {
    await sendMessage(phone, planCheck.message);
    return true;
  }

  await createTransaction(user.id, pending.transaction, pending.originalMessage);
  const now = new Date();
  const summary = await getMonthlySummary(user.id, now.getMonth() + 1, now.getFullYear());

  await saveConversationContext(user.id, {
    messages: appendHistory(context.messages, 'assistant', 'transacao_confirmada'),
    pendingAction: null
  });

  await sendMessage(
    phone,
    `Anotei! ✅\n${pending.transaction.type === 'income' ? '💰' : '💸'} ${formatCurrency(pending.transaction.amount)} — ${pending.transaction.category}\n\n${formatMonthlySummary({ ...summary, monthlyGoal: user.monthly_goal || 0 })}`
  );

  await trackEvent({ userId: user.id, eventType: 'transaction_confirmed', intent: 'register_transaction' });
  return true;
}

async function handleIntent(user, context, message, phone, aiResult) {
  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();

  if (aiResult.intent === 'register_transaction' && aiResult.transaction) {
    const count = await getMonthlyTransactionCount(user.id);
    const planCheck = enforcePlanLimit(user, count);
    if (!planCheck.allowed) {
      await sendMessage(phone, planCheck.message);
      return;
    }

    await saveConversationContext(user.id, {
      messages: appendHistory(context.messages, 'assistant', 'aguardando_confirmacao_transacao'),
      pendingAction: {
        type: 'confirm_transaction',
        transaction: aiResult.transaction,
        originalMessage: message
      }
    });

    await sendMessage(phone, formatTransactionConfirmation(aiResult.transaction));
    return;
  }

  if (aiResult.intent === 'query_balance') {
    const summary = await getMonthlySummary(user.id, month, year);
    await sendMessage(phone, formatMonthlySummary({ ...summary, monthlyGoal: user.monthly_goal || 0 }));
    return;
  }

  if (aiResult.intent === 'generate_report') {
    const lower = message.toLowerCase();
    if (lower.includes('ontem')) {
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const date = format(yesterday, 'yyyy-MM-dd');
      const rows = await getTransactionsByDateRange(user.id, date, date, 'expense');

      if (!rows.length) {
        await sendMessage(phone, 'Ontem você não registrou gastos.');
        return;
      }

      const lines = rows.map((r) => `• ${formatCurrency(r.amount)} — ${r.category} (${r.description})`);
      await sendMessage(phone, `Gastos de ontem (${formatDateLabel(date)}):\n${lines.join('\n')}`);
      return;
    }

    const breakdown = await getCategoryBreakdown(user.id, month, year);
    if (!breakdown.length) {
      await sendMessage(phone, 'Ainda não há gastos nesse mês para montar o relatório.');
      return;
    }

    const lines = breakdown.slice(0, 6).map((i) => `${i.category}: ${formatCurrency(i.amount)} (${i.percentage}%)`);
    await sendMessage(phone, `📊 Gastos por categoria no mês:\n${lines.join('\n')}`);
    return;
  }

  if (aiResult.intent === 'ask_projection') {
    const projection = await getProjection(user.id);
    const canSpend = projection.projectedRevenue - projection.currentExpense;
    const status = projection.projectedBalance >= 0 ? 'positivo ✅' : 'negativo ⚠️';

    await sendMessage(
      phone,
      [
        `📈 Projeção para fechamento do mês: ${status}`,
        `Receita projetada: ${formatCurrency(projection.projectedRevenue)}`,
        `Gasto projetado: ${formatCurrency(projection.projectedExpense)}`,
        `Saldo projetado: ${formatCurrency(projection.projectedBalance)}`,
        `Você ainda pode gastar cerca de ${formatCurrency(Math.max(0, canSpend))} sem ficar no vermelho.`
      ].join('\n')
    );
    return;
  }

  await sendMessage(phone, aiResult.response);
}

async function twilioWebhookHandler(req, res) {
  const start = Date.now();
  const rawPhone = req.body.From;
  const userMessage = sanitizeText(req.body.Body || '');
  const phone = normalizePhone(rawPhone);

  if (!phone || !userMessage) {
    return res.status(200).send('OK');
  }

  try {
    const user = await findOrCreateUser(phone);
    const context = await getConversationContext(user.id);
    const updatedMessages = appendHistory(context.messages, 'user', userMessage);

    await saveConversationContext(user.id, {
      messages: updatedMessages,
      pendingAction: context.pending_action
    });

    await trackEvent({ userId: user.id, eventType: 'message_received', metadata: { channel: 'whatsapp' } });

    if (!user.onboarded) {
      await handleOnboarding(user, { ...context, messages: updatedMessages }, userMessage, phone);
      return res.status(200).send('OK');
    }

    if (context.pending_action?.type === 'confirm_transaction') {
      await handlePendingConfirmation(user, { ...context, messages: updatedMessages }, userMessage, phone);
      return res.status(200).send('OK');
    }

    const aiResult = await processMessage(userMessage, updatedMessages, user);

    await trackEvent({
      userId: user.id,
      eventType: 'intent_detected',
      intent: aiResult.intent,
      metadata: { latency_ms: Date.now() - start }
    });

    await handleIntent(user, { ...context, messages: updatedMessages }, userMessage, phone, aiResult);

    if (aiResult.intent !== 'register_transaction') {
      await saveConversationContext(user.id, {
        messages: appendHistory(updatedMessages, 'assistant', aiResult.response),
        pendingAction: context.pending_action
      });
    }

    return res.status(200).send('OK');
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') {
      console.error('Falha no webhook Twilio:', error.message);
    }
    await sendMessage(phone, 'Tive um erro interno agora. Tenta de novo em alguns segundos.');
    return res.status(200).send('OK');
  }
}

module.exports = { twilioWebhookHandler };
