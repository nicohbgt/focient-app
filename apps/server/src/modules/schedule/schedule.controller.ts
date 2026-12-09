import { Router, Response, NextFunction } from 'express';
import {
  RippleRescheduleSchema,
  AutoScheduleRequestSchema,
  ApplyRescheduleSchema,
  BatchApplyRescheduleSchema,
  GeneratePlanSchema,
} from '@focient/contracts';
import { validateBody } from '../../middleware/validate.middleware.js';
import { authenticate, AuthenticatedRequest } from '../auth/auth.middleware.js';
import { scheduleService } from './schedule.service.js';

export const scheduleRouter = Router();
scheduleRouter.use(authenticate);

async function handleTodayPlan(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const requestedDate = typeof req.query.date === 'string' ? req.query.date : undefined;
    const plan = await scheduleService.getTodayPlan(req.user!.id, requestedDate);
    res.json(plan);
  } catch (error) {
    next(error);
  }
}

export async function handleIcsExport(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const dateStr = typeof req.query.date === 'string' ? req.query.date : undefined;
    const ics = await scheduleService.exportIcs(req.user!.id, dateStr);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="focient-schedule.ics"');
    res.status(200).send(ics);
  } catch (error) {
    next(error);
  }
}

// GET /api/schedule/export/ics & /api/schedule/export.ics
scheduleRouter.get('/export/ics', handleIcsExport);
scheduleRouter.get('/export.ics', handleIcsExport);

// GET /api/schedule/today-plan
scheduleRouter.get('/today-plan', handleTodayPlan);

// GET /api/schedule/weekly or /api/today-plan/weekly
scheduleRouter.get('/weekly', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const preview = await scheduleService.getWeeklyPreview(req.user!.id);
    res.json(preview);
  } catch (error) {
    next(error);
  }
});

// POST /api/schedule/rebalance or /api/today-plan/rebalance
scheduleRouter.post('/rebalance', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const preview = await scheduleService.getWeeklyPreview(req.user!.id);
    const shifts = Array.isArray(req.body?.shifts) ? req.body.shifts : [];
    if (shifts.length > 0) {
      const applied = await scheduleService.batchApplyReschedule(req.user!.id, shifts);
      res.json(applied);
      return;
    }

    const overloaded = preview.distribution.find((d) => d.percentage > 90);
    const lightest = [...preview.distribution].sort((a, b) => a.percentage - b.percentage)[0];
    res.json({
      success: true,
      message: overloaded
        ? `Rekomendasi penyeimbangan tersedia untuk ${overloaded.fullDayName} (${overloaded.percentage}%).`
        : 'Beban kerja pekan ini sudah berada dalam batas kapasitas.',
      rebalancedDay: overloaded?.fullDayName ?? lightest?.fullDayName ?? null,
      newPercentage: overloaded?.percentage ?? lightest?.percentage ?? 0,
      targetDay: lightest?.fullDayName ?? null,
      targetPercentage: lightest?.percentage ?? 0,
      suggestionsCount: preview.rebalanceSuggestions.length,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/schedule/backlog/schedule or /api/today-plan/backlog/schedule
scheduleRouter.post('/backlog/schedule', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const { taskId, scheduledTime } = req.body;
    if (!taskId || typeof taskId !== 'string') {
      res.status(400).json({ error: 'taskId wajib diisi.' });
      return;
    }
    const result = await scheduleService.scheduleBacklogTask(req.user!.id, taskId, scheduledTime);
    res.json(result);
  } catch (error) {
    next(error);
  }
});

// GET /api/schedule?date=YYYY-MM-DD
scheduleRouter.get('/', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  if (req.baseUrl.includes('today-plan')) {
    return handleTodayPlan(req, res, next);
  }

  try {
    const dateStr =
      typeof req.query.date === 'string' && req.query.date
        ? req.query.date
        : new Date().toISOString().split('T')[0];
    const blocks = await scheduleService.getBlocksForDate(req.user!.id, dateStr);
    res.json(blocks);
  } catch (error) {
    next(error);
  }
});

// POST /api/schedule/auto-schedule
scheduleRouter.post(
  '/auto-schedule',
  validateBody(AutoScheduleRequestSchema),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { date, preferredBufferMinutes } = req.body;
      const result = await scheduleService.autoSchedule(req.user!.id, date, preferredBufferMinutes);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/schedule/auto-place/:taskId
scheduleRouter.post('/auto-place/:taskId', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const dateStr =
      typeof req.query.date === 'string' && req.query.date
        ? req.query.date
        : new Date().toISOString().split('T')[0];
    const outcome = await scheduleService.autoPlaceTask(req.user!.id, req.params.taskId, dateStr);
    res.status(outcome.status).json(outcome.body);
  } catch (error) {
    next(error);
  }
});

// GET /api/schedule/triggers
scheduleRouter.get('/triggers', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const dateStr =
      typeof req.query.date === 'string' && req.query.date
        ? req.query.date
        : new Date().toISOString().split('T')[0];
    const assessment = await scheduleService.evaluateTriggers(req.user!.id, dateStr);
    res.json(assessment);
  } catch (error) {
    next(error);
  }
});

// POST /api/schedule/ripple-reschedule
scheduleRouter.post(
  '/ripple-reschedule',
  validateBody(RippleRescheduleSchema),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await scheduleService.rippleReschedule(req.user!.id, req.body);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/capacity/daily?date=YYYY-MM-DD
scheduleRouter.get('/capacity/daily', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const dateStr =
      typeof req.query.date === 'string' && req.query.date
        ? req.query.date
        : new Date().toISOString().split('T')[0];
    const summary = await scheduleService.getDailyCapacity(req.user!.id, dateStr);
    res.json(summary);
  } catch (error) {
    next(error);
  }
});

// POST /api/schedule/apply-reschedule
scheduleRouter.post(
  '/apply-reschedule',
  validateBody(ApplyRescheduleSchema),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await scheduleService.applyReschedule(req.user!.id, req.body);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/schedule/batch-apply-reschedule
scheduleRouter.post(
  '/batch-apply-reschedule',
  validateBody(BatchApplyRescheduleSchema),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await scheduleService.batchApplyReschedule(req.user!.id, req.body.shifts);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/schedule/generate-plan
scheduleRouter.post(
  '/generate-plan',
  validateBody(GeneratePlanSchema),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await scheduleService.generatePlan(req.user!.id, req.body);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  }
);
