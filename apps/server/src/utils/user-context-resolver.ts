import { prisma, type PrismaClient } from '@focient/database';

export interface UserExecutionContext {
  userId: string;
  timezone: string;
  workHourStart: string;
  workHourEnd: string;
  quietHoursStart: string;
  quietHoursEnd: string;
  quietHourEnabled: boolean;
  restTimePerTask: number;
  dailyCapacityMinutes: number;
  workingRhythm: string;
  schedulingStyle: string;
  notifications: {
    focusReminders: boolean;
    capacityAlerts: boolean;
    rippleSuggestions: boolean;
    dailySummary: boolean;
    pushNotifications: boolean;
  };
  categories: unknown[];
}

type UserContextDb = Pick<PrismaClient, 'user'>;

export class UserExecutionContextResolver {
  constructor(private readonly db: UserContextDb = prisma) {}

  async resolve(userId: string): Promise<UserExecutionContext> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      include: { notificationPreference: true, categories: true },
    });
    if (!user) throw new Error(`User ${userId} was not found`);
    const prefs = user.notificationPreference;
    return {
      userId,
      timezone: user.timezone ?? 'Asia/Jakarta',
      workHourStart: user.startWorkTime ?? user.workHourStart ?? '09:00',
      workHourEnd: user.endWorkTime ?? user.workHourEnd ?? '17:00',
      quietHoursStart: prefs?.quietHoursStart ?? '21:00',
      quietHoursEnd: prefs?.quietHoursEnd ?? '07:00',
      quietHourEnabled: prefs?.quietHourEnabled ?? true,
      restTimePerTask: user.restTimePerTask ?? 10,
      dailyCapacityMinutes: user.dailyCapacityMinutes ?? 480,
      workingRhythm: user.workingRhythm ?? 'Steady Pacer',
      schedulingStyle: user.schedulingStyle ?? 'Structured',
      notifications: {
        focusReminders: prefs?.focusReminders ?? true,
        capacityAlerts: prefs?.capacityAlerts ?? true,
        rippleSuggestions: prefs?.rippleSuggestions ?? true,
        dailySummary: prefs?.dailySummary ?? true,
        pushNotifications: prefs?.pushNotifications ?? true,
      },
      categories: user.categories,
    };
  }
}

export const userExecutionContextResolver = new UserExecutionContextResolver();
