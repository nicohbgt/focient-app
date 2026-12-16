import { prisma } from '@focient/database';
import { findLocalUserById, isDbAvailable } from './auth-server';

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

type ContextUser = {
  id: string;
  timezone?: string | null;
  startWorkTime?: string | null;
  endWorkTime?: string | null;
  workHourStart?: string | null;
  workHourEnd?: string | null;
  quietHourStart?: string | null;
  quietHourEnd?: string | null;
  quietHourEnabled?: boolean | null;
  restTimePerTask?: number | null;
  dailyCapacityMinutes?: number | null;
  workingRhythm?: string | null;
  schedulingStyle?: string | null;
  notificationPreference?: {
    quietHoursStart?: string | null;
    quietHoursEnd?: string | null;
    quietHourEnabled?: boolean | null;
    focusReminders?: boolean | null;
    capacityAlerts?: boolean | null;
    rippleSuggestions?: boolean | null;
    dailySummary?: boolean | null;
    pushNotifications?: boolean | null;
  } | null;
  categories?: unknown[];
};

export function normalizeUserExecutionContext(userId: string, user: ContextUser): UserExecutionContext {
  const pref = user.notificationPreference;
  return {
    userId,
    timezone: user.timezone ?? 'Asia/Jakarta',
    workHourStart: user.startWorkTime ?? user.workHourStart ?? '09:00',
    workHourEnd: user.endWorkTime ?? user.workHourEnd ?? '17:00',
    quietHoursStart: pref?.quietHoursStart ?? user.quietHourStart ?? '21:00',
    quietHoursEnd: pref?.quietHoursEnd ?? user.quietHourEnd ?? '07:00',
    quietHourEnabled: pref?.quietHourEnabled ?? user.quietHourEnabled ?? true,
    restTimePerTask: user.restTimePerTask ?? 10,
    dailyCapacityMinutes: user.dailyCapacityMinutes ?? 480,
    workingRhythm: user.workingRhythm ?? 'Steady Pacer',
    schedulingStyle: user.schedulingStyle ?? 'Structured',
    notifications: {
      focusReminders: pref?.focusReminders ?? true,
      capacityAlerts: pref?.capacityAlerts ?? true,
      rippleSuggestions: pref?.rippleSuggestions ?? true,
      dailySummary: pref?.dailySummary ?? true,
      pushNotifications: pref?.pushNotifications ?? true,
    },
    categories: user.categories ?? [],
  };
}

export class UserExecutionContextResolver {
  async resolve(userId: string): Promise<UserExecutionContext> {
    let user: ContextUser | null = null;
    if (isDbAvailable()) {
      user = await prisma.user.findUnique({
        where: { id: userId },
        include: { notificationPreference: true, categories: true },
      }) as ContextUser | null;
    }
    if (!user) {
      const local = findLocalUserById(userId);
      if (!local) throw new Error(`User ${userId} was not found`);
      user = local as ContextUser;
    }
    return normalizeUserExecutionContext(userId, user);
  }
}

export const userExecutionContextResolver = new UserExecutionContextResolver();
