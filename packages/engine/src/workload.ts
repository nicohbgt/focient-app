import type { CapacityStatus, WorkloadSummaryDto, EnergyDistributionDto, EnergyLevel } from '@focient/contracts';
import { classifyCapacityStatus } from './time.js';

export interface OverloadAlertInfo {
  shouldAlert: boolean;
  severity: 'INFO' | 'WARNING' | 'SUCCESS';
  title: string;
  message: string;
  recommendedAction: 'REBALANCE' | 'LOCK_TOP_3' | 'NONE';
  isAmberBanner: boolean;
}

export interface TaskWithEnergyInput {
  durationMinutes: number;
  energyLevel?: EnergyLevel | string | null;
  status?: string;
}

/**
 * FoCient Shared Workload & Daily Capacity Engine (Single Source of Truth).
 */
export class WorkloadEngine {
  calculateEnergyDistribution(tasks: TaskWithEnergyInput[]): EnergyDistributionDto {
    const activeTasks = tasks.filter((t) => t.status !== 'COMPLETED');
    let lowMinutes = 0;
    let mediumMinutes = 0;
    let highMinutes = 0;
    let highEnergyCount = 0;

    for (const t of activeTasks) {
      const level = (t.energyLevel || 'MEDIUM').toUpperCase();
      if (level === 'HIGH') {
        highMinutes += t.durationMinutes;
        highEnergyCount++;
      } else if (level === 'LOW') {
        lowMinutes += t.durationMinutes;
      } else {
        mediumMinutes += t.durationMinutes;
      }
    }

    const isHighEnergyOverload = highEnergyCount > 2 || highMinutes > 180;
    const energyAdvice = isHighEnergyOverload
      ? 'Terdapat lebih dari 2 tugas energi tinggi hari ini. Pertimbangkan untuk memecah atau menyelingi dengan tugas ringan agar fokus kognitif tetap terjaga.'
      : undefined;

    return {
      lowMinutes,
      mediumMinutes,
      highMinutes,
      highEnergyCount,
      isHighEnergyOverload,
      energyAdvice,
    };
  }

  calculateWorkload(
    date: string,
    allocatedMinutes: number,
    capacityMinutes = 480,
    taskCount = 0,
    completedCount = 0,
    tasks?: TaskWithEnergyInput[]
  ): WorkloadSummaryDto {
    const safeCapacity = Math.max(1, capacityMinutes);
    const rawPercentage = (allocatedMinutes / safeCapacity) * 100;
    const percentage = Math.round(rawPercentage * 100) / 100;
    const status: CapacityStatus = classifyCapacityStatus(percentage);
    const isOverloaded = status === 'OVERLOAD';
    const energyBreakdown = tasks ? this.calculateEnergyDistribution(tasks) : undefined;

    return {
      date,
      allocatedMinutes,
      capacityMinutes: safeCapacity,
      percentage,
      status,
      taskCount,
      completedCount,
      isOverloaded,
      energyBreakdown,
    };
  }

  getOverloadAlert(summary: WorkloadSummaryDto): OverloadAlertInfo {
    switch (summary.status) {
      case 'OVERLOAD':
        return {
          shouldAlert: true,
          isAmberBanner: true,
          severity: 'WARNING',
          title: 'Kapasitas Harian Terlampaui',
          message:
            'Alokasi fokus melebihi batas jam kerja harian Anda. Pertimbangkan untuk menggeser tugas non-kritis ke besok tanpa beban.',
          recommendedAction: 'REBALANCE',
        };
      case 'NEAR_CAPACITY':
        return {
          shouldAlert: true,
          isAmberBanner: false,
          severity: 'INFO',
          title: 'Mendekati Kapasitas Penuh',
          message:
            'Jadwal harian Anda hampir terisi penuh. Kunci 3 prioritas utama Anda sebelum menambah komitmen baru.',
          recommendedAction: 'LOCK_TOP_3',
        };
      case 'OPTIMAL':
        return {
          shouldAlert: false,
          isAmberBanner: false,
          severity: 'SUCCESS',
          title: 'Ritme Fokus Seimbang',
          message: 'Ritme kerja produktif, seimbang, dan berkelanjutan.',
          recommendedAction: 'NONE',
        };
      case 'LIGHT':
      default:
        return {
          shouldAlert: false,
          isAmberBanner: false,
          severity: 'INFO',
          title: 'Kapasitas Masih Luang',
          message: 'Beban kerja santai dengan banyak ruang untuk fokus atau pemulihan.',
          recommendedAction: 'NONE',
        };
    }
  }
}

export const workloadEngine = new WorkloadEngine();
