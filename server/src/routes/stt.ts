import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import type { MenuRepository } from '../db/repository.js';
import { loadCanonicalSeedMenu } from '../db/seed.js';
import type { ServerEnv } from '../env.js';
import {
  SARVAM_MAX_FILE_BYTES,
  SttServiceError,
  buildMenuKeyterms,
  transcribeWithSarvam,
} from '../stt/sarvamService.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: SARVAM_MAX_FILE_BYTES,
    files: 1,
  },
});

export function createSttRouter(
  env: ServerEnv,
  getMenuRepo: () => MenuRepository | null
): Router {
  const router = Router();

  router.post(
    '/',
    (req: Request, res: Response, next: NextFunction) => {
      upload.single('audio')(req, res, (err: unknown) => {
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            res.status(413).json({
              error: 'Audio recording exceeds the 10 MB limit (keep recordings under 30s).',
              code: 'FILE_TOO_LARGE',
            });
            return;
          }
          res.status(400).json({ error: err.message, code: 'INVALID_AUDIO' });
          return;
        }
        if (err) {
          res.status(400).json({ error: 'Invalid multipart audio upload', code: 'INVALID_AUDIO' });
          return;
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      if (!req.file) {
        res.status(400).json({
          error: 'No audio file provided in multipart field "audio".',
          code: 'INVALID_AUDIO',
        });
        return;
      }

      const languageCode =
        typeof req.body?.language_code === 'string' ? req.body.language_code : 'unknown';

      let keyterms: string[] = [];
      const menuRepo = getMenuRepo();
      if (menuRepo) {
        try {
          const menu = await Promise.race([
            menuRepo.listMenuItems(),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Menu keyterm fetch timeout')), 1500)
            ),
          ]);
          keyterms = buildMenuKeyterms(menu);
        } catch {
          // Fast fallback to canonical seed_menu.json keyterms if DB is slow/unreachable
          keyterms = buildMenuKeyterms(loadCanonicalSeedMenu());
        }
      } else {
        keyterms = buildMenuKeyterms(loadCanonicalSeedMenu());
      }

      try {
        const result = await transcribeWithSarvam(env, {
          buffer: req.file.buffer,
          mimetype: req.file.mimetype,
          originalname: req.file.originalname,
          languageCode,
          mode: 'codemix',
          keyterms,
        });
        res.json(result);
      } catch (err) {
        if (err instanceof SttServiceError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({
          error: 'Unexpected server error during speech transcription.',
          code: 'UPSTREAM_ERROR',
        });
      }
    }
  );

  return router;
}
