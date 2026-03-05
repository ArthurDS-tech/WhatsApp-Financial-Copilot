const request = require('supertest');

jest.mock('../../src/services/reports', () => ({
  getMonthlySummary: jest.fn(),
  getCategoryBreakdown: jest.fn(),
  getProjection: jest.fn()
}));

jest.mock('../../src/services/transactions', () => ({
  findUserByPhone: jest.fn(),
  getRecentTransactions: jest.fn()
}));

jest.mock('../../src/webhooks/twilio', () => ({
  twilioWebhookHandler: (_req, res) => res.status(200).send('OK')
}));

const reports = require('../../src/services/reports');
const transactions = require('../../src/services/transactions');
const { createApp } = require('../../src/app');

describe('Admin API', () => {
  beforeEach(() => {
    process.env.WEBHOOK_SECRET = 'secret';

    transactions.findUserByPhone.mockResolvedValue({
      id: 'u1',
      name: 'Maria',
      phone: '+5511988887777',
      plan: 'pro',
      monthly_goal: 10000,
      onboarded: true
    });

    reports.getMonthlySummary.mockResolvedValue({ revenue: 8000, expense: 2400, balance: 5600, topCategories: [] });
    reports.getCategoryBreakdown.mockResolvedValue([{ category: 'Alimentação', amount: 900, percentage: 37.5 }]);
    reports.getProjection.mockResolvedValue({
      currentRevenue: 8000,
      currentExpense: 2400,
      projectedRevenue: 12000,
      projectedExpense: 4000,
      projectedBalance: 8000,
      remainingDays: 10
    });

    transactions.getRecentTransactions.mockResolvedValue([
      {
        id: 't1',
        transaction_date: '2026-03-05',
        type: 'income',
        amount: 3000,
        category: 'Receita Cliente',
        description: 'Projeto X',
        original_message: 'Recebi 3000'
      }
    ]);
  });

  it('bloqueia acesso sem token admin', async () => {
    const app = createApp();
    await request(app).get('/api/admin/dashboard?phone=+5511988887777').expect(401);
  });

  it('retorna dashboard com token válido', async () => {
    const app = createApp();
    const res = await request(app)
      .get('/api/admin/dashboard?phone=+5511988887777')
      .set('x-admin-token', 'secret')
      .expect(200);

    expect(res.body.user.name).toBe('Maria');
    expect(res.body.summary.balance).toBe(5600);
    expect(Array.isArray(res.body.recent_transactions)).toBe(true);
  });

  it('exporta csv para plano pro', async () => {
    const app = createApp();
    const res = await request(app)
      .get('/api/admin/export/csv?phone=+5511988887777')
      .set('x-admin-token', 'secret')
      .expect(200);

    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.text).toContain('categoria,descricao');
    expect(res.text).toContain('Projeto X');
  });

  it('bloqueia csv para plano free', async () => {
    transactions.findUserByPhone.mockResolvedValueOnce({
      id: 'u2',
      name: 'Carlos',
      phone: '+5511977776666',
      plan: 'free',
      monthly_goal: 0,
      onboarded: true
    });

    const app = createApp();
    const res = await request(app)
      .get('/api/admin/export/csv?phone=+5511977776666')
      .set('x-admin-token', 'secret')
      .expect(403);

    expect(res.body.error).toContain('plano Pro');
  });
});
