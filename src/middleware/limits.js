function enforcePlanLimit(user, monthlyTransactionCount) {
  if (user.plan === 'pro') {
    return { allowed: true, message: null };
  }

  const freeLimit = 30;
  if (monthlyTransactionCount >= freeLimit) {
    return {
      allowed: false,
      message:
        'Seu plano Free chegou ao limite de 30 transações/mês. Para continuar registrando sem limite, faça upgrade para o plano Pro (R$29/mês).'
    };
  }

  return { allowed: true, message: null };
}

module.exports = { enforcePlanLimit };
