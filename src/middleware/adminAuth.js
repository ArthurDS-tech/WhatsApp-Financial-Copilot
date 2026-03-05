function requireAdminAuth(req, res, next) {
  const expected = process.env.WEBHOOK_SECRET;
  const token = req.headers['x-admin-token'];

  if (!expected) {
    return res.status(500).json({ error: 'WEBHOOK_SECRET não configurado no ambiente.' });
  }

  if (!token || token !== expected) {
    return res.status(401).json({ error: 'Não autorizado.' });
  }

  return next();
}

module.exports = { requireAdminAuth };
