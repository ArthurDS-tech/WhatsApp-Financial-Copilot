#!/usr/bin/env node
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { format } = require('date-fns');
const { findUserByPhone, getRecentTransactions } = require('../src/services/transactions');
const { toCsv } = require('../src/utils/csv');

async function main() {
  const phone = process.argv[2];
  if (!phone) {
    throw new Error('Uso: node scripts/export-csv.js +5511999999999');
  }

  const user = await findUserByPhone(phone);
  if (!user) {
    throw new Error('Usuário não encontrado para o telefone informado.');
  }

  if (user.plan !== 'pro') {
    throw new Error('Exportação CSV disponível apenas para usuários do plano Pro.');
  }

  const transactions = await getRecentTransactions(user.id, 2000);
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
  const outputDir = path.join(process.cwd(), 'exports');
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const fileName = `transacoes-${phone}-${format(new Date(), 'yyyyMMdd-HHmm')}.csv`;
  const outputPath = path.join(outputDir, fileName);
  fs.writeFileSync(outputPath, `\uFEFF${csv}`);

  console.log(`Arquivo gerado: ${outputPath}`);
}

main().catch((error) => {
  console.error('Erro:', error.message);
  process.exit(1);
});
