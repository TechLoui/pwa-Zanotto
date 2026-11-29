export function notFoundHandler(req, res) {
  res.status(404).json({ error: 'Rota não encontrada', path: req.originalUrl });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({
    error: status >= 500 ? 'Erro interno' : err.message,
    ...(err.details ? { details: err.details } : {}),
  });
}
