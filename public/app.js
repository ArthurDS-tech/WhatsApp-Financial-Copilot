const loadBtn = document.getElementById('loadBtn');
const exportBtn = document.getElementById('exportBtn');
const tokenInput = document.getElementById('token');
const phoneInput = document.getElementById('phone');
const statusBox = document.getElementById('status');
const dashboard = document.getElementById('dashboard');

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

function showStatus(message, isError = false) {
  statusBox.textContent = message;
  statusBox.classList.remove('hidden');
  statusBox.style.background = isError ? '#fde7e1' : '#fef5da';
  statusBox.style.borderColor = isError ? '#f1b8a8' : '#f4e0a2';
}

function hideStatus() {
  statusBox.classList.add('hidden');
}

function getAuth() {
  return {
    token: tokenInput.value.trim(),
    phone: phoneInput.value.trim()
  };
}

async function loadDashboard() {
  const { token, phone } = getAuth();
  if (!token || !phone) {
    showStatus('Preencha token e telefone.', true);
    return;
  }

  hideStatus();

  try {
    const response = await fetch(`/api/admin/dashboard?phone=${encodeURIComponent(phone)}`, {
      headers: {
        'x-admin-token': token
      }
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Falha ao carregar dashboard.');
    }

    renderDashboard(data);
  } catch (error) {
    showStatus(error.message, true);
    dashboard.classList.add('hidden');
  }
}

function renderDashboard(data) {
  dashboard.classList.remove('hidden');

  document.getElementById('kpiRevenue').textContent = BRL.format(data.summary.revenue || 0);
  document.getElementById('kpiExpense').textContent = BRL.format(data.summary.expense || 0);
  document.getElementById('kpiBalance').textContent = BRL.format(data.summary.balance || 0);
  document.getElementById('kpiProjection').textContent = BRL.format(data.projection.projectedBalance || 0);

  const userMeta = document.getElementById('userMeta');
  userMeta.innerHTML = '';
  [
    `Nome: ${data.user.name || 'Não informado'}`,
    `Telefone: ${data.user.phone}`,
    `Plano: ${data.user.plan}`,
    `Meta mensal: ${BRL.format(data.user.monthly_goal || 0)}`,
    `Onboarding: ${data.user.onboarded ? 'Concluído' : 'Pendente'}`
  ].forEach((line) => {
    const li = document.createElement('li');
    li.textContent = line;
    userMeta.appendChild(li);
  });

  const categories = document.getElementById('categories');
  categories.innerHTML = '';
  if (!data.categories.length) {
    const li = document.createElement('li');
    li.textContent = 'Sem gastos no mês.';
    categories.appendChild(li);
  } else {
    data.categories.forEach((item) => {
      const li = document.createElement('li');
      li.textContent = `${item.category}: ${BRL.format(item.amount)} (${item.percentage}%)`;
      categories.appendChild(li);
    });
  }

  const table = document.getElementById('transactions');
  table.innerHTML = '';
  data.recent_transactions.forEach((tx) => {
    const tr = document.createElement('tr');
    const typeLabel = tx.type === 'income' ? 'Receita' : 'Despesa';
    tr.innerHTML = `
      <td>${tx.transaction_date}</td>
      <td class="tipo-${tx.type}">${typeLabel}</td>
      <td>${tx.category}</td>
      <td>${tx.description}</td>
      <td>${BRL.format(Number(tx.amount || 0))}</td>
    `;
    table.appendChild(tr);
  });

  showStatus('Dashboard atualizado com sucesso.');
}

async function exportCsv() {
  const { token, phone } = getAuth();
  if (!token || !phone) {
    showStatus('Preencha token e telefone.', true);
    return;
  }

  try {
    const response = await fetch(`/api/admin/export/csv?phone=${encodeURIComponent(phone)}`, {
      headers: {
        'x-admin-token': token
      }
    });

    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.error || 'Falha na exportação CSV.');
    }

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `transacoes-${phone}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    showStatus('CSV exportado com sucesso.');
  } catch (error) {
    showStatus(error.message, true);
  }
}

loadBtn.addEventListener('click', loadDashboard);
exportBtn.addEventListener('click', exportCsv);
