import { Router, Response } from 'express';
import { TaskPriority, TaskStatus } from '@focient/database';
import {
  CreateTaskSchema,
  UpdateTaskSchema,
  TaskFilterSchema,
  MarkTaskCompleteSchema,
} from '@focient/contracts';
import { validateBody, validateQuery } from '../../middleware/validate.middleware.js';
import { authenticate, AuthenticatedRequest } from '../auth/auth.middleware.js';
import { taskService, formatTask } from './task.service.js';

export { formatTask };
export const taskRouter = Router();
taskRouter.use(authenticate);

// GET /api/tasks
taskRouter.get('/', validateQuery(TaskFilterSchema), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const query = req.query as {
      status?: TaskStatus;
      priority?: TaskPriority;
      isFocusTop3?: boolean;
      date?: string;
    };
    const tasks = await taskService.listTasks(req.user!.id, query);
    res.json(tasks);
  } catch (error) {
    next(error);
  }
});

// GET /api/tasks/top-3
taskRouter.get('/top-3', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const top3 = await taskService.getTop3Tasks(req.user!.id);
    res.json(top3);
  } catch (error) {
    next(error);
  }
});

// GET /api/tasks/:id
taskRouter.get('/:id', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const task = await taskService.getTaskById(req.user!.id, req.params.id);
    res.json(task);
  } catch (error) {
    next(error);
  }
});

// POST /api/tasks
taskRouter.post('/', validateBody(CreateTaskSchema), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const result = await taskService.createTask(req.user!.id, req.body);
    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
});

// POST /api/tasks/:id/complete
taskRouter.post(
  '/:id/complete',
  validateBody(MarkTaskCompleteSchema),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const result = await taskService.completeTask(req.user!.id, req.params.id, req.body);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/tasks/:id
taskRouter.patch('/:id', validateBody(UpdateTaskSchema), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const updated = await taskService.updateTask(req.user!.id, req.params.id, req.body);
    res.json(updated);
  } catch (error) {
    next(error);
  }
});

// DELETE /api/tasks/:id
taskRouter.delete('/:id', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const result = await taskService.deleteTask(req.user!.id, req.params.id);
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
});
