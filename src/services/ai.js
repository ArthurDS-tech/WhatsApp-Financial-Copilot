const Anthropic = require('@anthropic-ai/sdk');
const { FINANCIAL_SYSTEM_PROMPT } = require('../prompts/financial');
const { parseRelativeDate } = require('../utils/parser');

const anthropic = process.env.ANTHROPIC_API_KEY
  ? new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
  : null;

function extractJson(text) {
  try {
    return JSON.parse(text);
  } catch (error) {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) throw error;
    return JSON.parse(match[0]);
  }
}

function normalizeAiResponse(payload, userMessage) {
  const base = {
    intent: payload.intent || 'chitchat',
    transaction: payload.transaction || null,
    response: payload.response || 'Não entendi direito. Pode me explicar de outro jeito?',
    needs_confirmation: Boolean(payload.needs_confirmation),
    alert: payload.alert || null
  };

  if (base.transaction) {
    base.transaction.date = base.transaction.date || parseRelativeDate(userMessage);
  }

  return base;
}

function heuristicFallback(userMessage) {
  const lower = userMessage.toLowerCase();
  const amountMatch = lower.match(/(?:r\$\s*)?(\d+[\d.,]*)/);
  const amount = amountMatch ? Number(amountMatch[1].replace(/\./g, '').replace(',', '.')) : null;

  if ((lower.includes('gastei') || lower.includes('paguei') || lower.includes('comprei')) && amount) {
    return {
      intent: 'register_transaction',
      transaction: {
        type: 'expense',
        amount,
        category: 'Outros',
        description: userMessage,
        date: parseRelativeDate(userMessage)
      },
      response: 'Posso registrar esse gasto para você.',
      needs_confirmation: true,
      alert: null
    };
  }

  if ((lower.includes('recebi') || lower.includes('ganhei') || lower.includes('entrou')) && amount) {
    return {
      intent: 'register_transaction',
      transaction: {
        type: 'income',
        amount,
        category: 'Receita Cliente',
        description: userMessage,
        date: parseRelativeDate(userMessage)
      },
      response: 'Posso registrar essa receita para você.',
      needs_confirmation: true,
      alert: null
    };
  }

  if (lower.includes('saldo') || lower.includes('como tô') || lower.includes('como estou')) {
    return {
      intent: 'query_balance',
      transaction: null,
      response: 'Vou puxar seu saldo do mês agora. 📊',
      needs_confirmation: false,
      alert: null
    };
  }

  if (lower.includes('proje') || lower.includes('vou fechar')) {
    return {
      intent: 'ask_projection',
      transaction: null,
      response: 'Vou calcular sua projeção de fechamento do mês. 📈',
      needs_confirmation: false,
      alert: null
    };
  }

  return {
    intent: 'chitchat',
    transaction: null,
    response: 'Posso te ajudar a registrar gastos/receitas e ver relatórios. Ex: "Gastei R$120 no mercado".',
    needs_confirmation: false,
    alert: null
  };
}

async function callAnthropic(userMessage, context, userData) {
  if (!anthropic) throw new Error('ANTHROPIC_API_KEY não configurada.');

  const message = await anthropic.messages.create({
    model: 'claude-3-5-sonnet-20241022',
    max_tokens: 600,
    temperature: 0.1,
    system: FINANCIAL_SYSTEM_PROMPT,
    messages: [
      {
        role: 'user',
        content: JSON.stringify({
          user: {
            name: userData?.name,
            monthly_goal: userData?.monthly_goal,
            plan: userData?.plan
          },
          context,
          message: userMessage
        })
      }
    ]
  });

  return message.content?.[0]?.text || '{}';
}

async function callOpenAI(userMessage, context, userData) {
  if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY não configurada.');

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: FINANCIAL_SYSTEM_PROMPT },
        {
          role: 'user',
          content: JSON.stringify({
            user: {
              name: userData?.name,
              monthly_goal: userData?.monthly_goal,
              plan: userData?.plan
            },
            context,
            message: userMessage
          })
        }
      ]
    })
  });

  if (!response.ok) {
    throw new Error(`OpenAI retornou ${response.status}`);
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content || '{}';
}

async function processMessage(userMessage, context, userData) {
  try {
    const provider = (process.env.AI_PROVIDER || 'anthropic').toLowerCase();
    const raw = provider === 'openai'
      ? await callOpenAI(userMessage, context, userData)
      : await callAnthropic(userMessage, context, userData);

    const parsed = extractJson(raw);
    return normalizeAiResponse(parsed, userMessage);
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') {
      console.error('Falha IA, usando fallback:', error.message);
    }
    return heuristicFallback(userMessage);
  }
}

module.exports = { processMessage };
