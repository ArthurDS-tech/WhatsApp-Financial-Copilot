const request = require('supertest');

jest.mock('../../src/services/twilio', () => ({
  sendMessage: jest.fn().mockResolvedValue({ sid: 'SM123' })
}));

jest.mock('../../src/services/ai', () => ({
  processMessage: jest.fn()
}));

jest.mock('../../src/services/reports', () => ({
  getMonthlySummary: jest.fn(),
  getCategoryBreakdown: jest.fn(),
  getProjection: jest.fn()
}));

jest.mock('../../src/services/analytics', () => ({
  trackEvent: jest.fn().mockResolvedValue(undefined)
}));

jest.mock('../../src/services/transactions', () => ({
  findOrCreateUser: jest.fn(),
  updateUser: jest.fn(),
  getConversationContext: jest.fn(),
  saveConversationContext: jest.fn(),
  createTransaction: jest.fn(),
  getMonthlyTransactionCount: jest.fn(),
  getTransactionsByDateRange: jest.fn()
}));

const transactions = require('../../src/services/transactions');
const ai = require('../../src/services/ai');
const reports = require('../../src/services/reports');
const twilio = require('../../src/services/twilio');

const { createApp } = require('../../src/app');

describe('Webhook Twilio', () => {
  const user = {
    id: 'user-1',
    phone: '+5511999999999',
    name: null,
    onboarded: false,
    monthly_goal: 0,
    plan: 'free'
  };

  let context;

  beforeEach(() => {
    process.env.WEBHOOK_SECRET = 'secret';
    process.env.NODE_ENV = 'test';
    process.env.TWILIO_VALIDATE_SIGNATURE = 'false';

    context = {
      user_id: user.id,
      messages: [],
      pending_action: null
    };

    transactions.findOrCreateUser.mockResolvedValue(user);
    transactions.getConversationContext.mockImplementation(async () => context);
    transactions.saveConversationContext.mockImplementation(async (_userId, payload) => {
      context = {
        ...context,
        messages: payload.messages,
        pending_action: payload.pendingAction
      };
    });

    transactions.updateUser.mockImplementation(async (_id, updates) => ({ ...user, ...updates }));
    transactions.getMonthlyTransactionCount.mockResolvedValue(0);
    reports.getMonthlySummary.mockResolvedValue({
      revenue: 3000,
      expense: 1000,
      balance: 2000,
      topCategories: []
    });
  });

  it('executa onboarding completo em duas mensagens', async () => {
    const app = createApp();

    await request(app)
      .post('/webhook/twilio')
      .type('form')
      .send({ From: 'whatsapp:+5511999999999', Body: 'Oi' })
      .expect(200);

    expect(context.pending_action).toEqual({ type: 'onboarding', step: 'name' });
    expect(twilio.sendMessage).toHaveBeenCalledWith('+5511999999999', expect.stringContaining('qual é o seu nome'));

    context.pending_action = { type: 'onboarding', step: 'name' };

    await request(app)
      .post('/webhook/twilio')
      .type('form')
      .send({ From: 'whatsapp:+5511999999999', Body: 'João Silva' })
      .expect(200);

    expect(transactions.updateUser).toHaveBeenCalledWith(user.id, { name: 'João Silva' });
    expect(context.pending_action).toEqual({ type: 'onboarding', step: 'goal' });

    context.pending_action = { type: 'onboarding', step: 'goal' };

    await request(app)
      .post('/webhook/twilio')
      .type('form')
      .send({ From: 'whatsapp:+5511999999999', Body: '6000' })
      .expect(200);

    expect(transactions.updateUser).toHaveBeenCalledWith(user.id, { monthly_goal: 6000, onboarded: true });
    expect(context.pending_action).toBeNull();
  });

  it('cria pendência de confirmação e salva transação após SIM', async () => {
    const app = createApp();
    user.onboarded = true;

    ai.processMessage.mockResolvedValue({
      intent: 'register_transaction',
      transaction: {
        type: 'expense',
        amount: 120,
        category: 'Alimentação',
        description: 'mercado',
        date: '2026-03-05'
      },
      response: 'Ok',
      needs_confirmation: true,
      alert: null
    });

    await request(app)
      .post('/webhook/twilio')
      .type('form')
      .send({ From: 'whatsapp:+5511999999999', Body: 'Gastei 120 no mercado hoje' })
      .expect(200);

    expect(context.pending_action.type).toBe('confirm_transaction');
    expect(twilio.sendMessage).toHaveBeenCalledWith('+5511999999999', expect.stringContaining('Confere esse lançamento'));

    await request(app)
      .post('/webhook/twilio')
      .type('form')
      .send({ From: 'whatsapp:+5511999999999', Body: 'sim' })
      .expect(200);

    expect(transactions.createTransaction).toHaveBeenCalledWith(
      user.id,
      expect.objectContaining({ amount: 120, type: 'expense' }),
      'Gastei 120 no mercado hoje'
    );
    expect(context.pending_action).toBeNull();
  });
});
