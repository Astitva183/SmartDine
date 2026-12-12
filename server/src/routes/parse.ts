import { Router, type Request, type Response } from 'express';
import { ParseRequestPayloadSchema } from '@smartdine/shared';
import type { MenuRepository } from '../db/repository.js';
import { loadCanonicalSeedMenu } from '../db/seed.js';
import type { ServerEnv } from '../env.js';
import { GeminiApiError } from '../llm/geminiParser.js';
import { parseOrderTranscript } from '../llm/parseService.js';

export function createParseRouter(
  env: ServerEnv,
  getMenuRepo: () => MenuRepository | null
): Router {
  const router = Router();

  router.post('/', async (req: Request, res: Response) => {
    const parsedReq = ParseRequestPayloadSchema.safeParse(req.body);
    if (!parsedReq.success) {
      res.status(400).json({
        error: 'Invalid parse request payload',
        details: parsedReq.error.flatten(),
      });
      return;
    }

    const menuRepo = getMenuRepo();
    let menu;
    if (menuRepo) {
      try {
        menu = await Promise.race([
          menuRepo.listMenuItems(),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Menu fetch timeout')), 1500)
          ),
        ]);
      } catch {
        menu = loadCanonicalSeedMenu();
      }
    } else {
      menu = loadCanonicalSeedMenu();
    }

    try {
      const result = await parseOrderTranscript(env, {
        transcript: parsedReq.data.transcript,
        tableNumber: parsedReq.data.table_number,
        currentOrder: parsedReq.data.current_draft_or_ticket,
        menu,
        useDemo: parsedReq.data.use_demo,
      });
      res.json(result);
    } catch (err) {
      if (err instanceof GeminiApiError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({
        error: 'Unexpected error while parsing order.',
        code: 'PARSE_ERROR',
      });
    }
  });

  return router;
}
