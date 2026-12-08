import { Router, Response } from 'express';
import { CreateCategorySchema } from '@focient/contracts';
import { authenticate, AuthenticatedRequest } from '../auth/auth.middleware.js';
import { validateBody } from '../../middleware/validate.middleware.js';
import { categoryService, STANDARD_CATEGORIES } from './category.service.js';

export { STANDARD_CATEGORIES };
export const categoryRouter = Router();
categoryRouter.use(authenticate);

// GET /api/categories
categoryRouter.get('/', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const categories = await categoryService.listOrSeedCategories(req.user!.id);
    res.json(categories);
  } catch (error) {
    next(error);
  }
});

// POST /api/categories
categoryRouter.post(
  '/',
  validateBody(CreateCategorySchema),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const created = await categoryService.createCategory(req.user!.id, req.body);
      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/categories/:id
categoryRouter.delete('/:id', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    await categoryService.deleteCategory(req.user!.id, req.params.id);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});
