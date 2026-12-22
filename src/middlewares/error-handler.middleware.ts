import { ErrorRequestHandler } from 'express';

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  const status: number = error.status ?? 500;
  if (status >= 500) console.error(error);
  res.status(status).json({ message: status >= 500 ? 'Error interno del servidor' : error.message });
};
