import { Router } from 'express';
import { autenticar, soloLecturaParaConsulta } from '../middlewares/auth.middleware';
import { analisisRouter } from './analisis.routes';
import { authRouter } from './auth.routes';
import { papelesRouter } from './papeles.routes';
import { recursosRouter } from './recursos.routes';

export const apiRouter = Router();

apiRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});
apiRouter.use('/auth', authRouter);
apiRouter.use(autenticar, soloLecturaParaConsulta);
apiRouter.use(analisisRouter);
apiRouter.use('/papeles', papelesRouter);
apiRouter.use(recursosRouter);
