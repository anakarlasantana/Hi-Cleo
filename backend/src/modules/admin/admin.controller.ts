import { Router, type Request, type Response, type NextFunction } from 'express';
import { container } from '../../container.js';
import { adminRateLimit } from '../../shared/middleware/security.js';

/**
 * Rotas administrativas de conexão da Cleo — DEPLOY-007.
 *
 * Substitui o caminho `ssh -L 8080:...` + Evolution Manager, que dependia do IP
 * do container (muda a cada recriação) e de copiar a API Key certa do servidor.
 * Ver `spec/DEPLOY-007`.
 */
export const adminRouter = Router();

/**
 * Guard de token.
 *
 * Responde **404**, não 401/403: a rota não deve revelar que existe. Quem não
 * tem o token não consegue distinguir esta rota de uma inexistente.
 *
 * O token vem por header (`X-Admin-Token`), não por query — query string entra
 * em log de acesso e em `Referer`.
 */
function exigirToken(req: Request, res: Response, next: NextFunction): void {
  const recebido = (req.headers['x-admin-token'] as string | undefined) ?? null;

  if (!container.adminService.tokenValido(recebido)) {
    res.status(404).json({ error: 'Not found' });
    return;
  }

  // A resposta carrega o QR: nunca cachear.
  res.setHeader('Cache-Control', 'no-store');
  next();
}

adminRouter.use(adminRateLimit);

/** Estado atual da Cleo (`open` / `connecting` / `close`). */
adminRouter.get('/conectar/estado', exigirToken, async (_req: Request, res: Response) => {
  try {
    res.json(await container.adminService.estado());
  } catch (error) {
    container.logger.error({ err: error }, 'erro ao ler estado da Cleo');
    res.status(500).json({ error: 'Erro ao consultar a conexão' });
  }
});

/** QR da Cleo + estado. */
adminRouter.get('/conectar/qr', exigirToken, async (_req: Request, res: Response) => {
  try {
    res.json(await container.adminService.qr());
  } catch (error) {
    // A mensagem de erro nunca inclui o QR (CA-7).
    container.logger.error({ err: error }, 'erro ao gerar QR da Cleo');
    res.status(500).json({ error: 'Erro ao gerar QR' });
  }
});
