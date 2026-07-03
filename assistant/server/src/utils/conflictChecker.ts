import { FIXED_GROUP_TRAININGS, INDIVIDUAL_DURATION_MINUTES, LocationId } from '../config/constants.js';
import { addMinutes, timesOverlap, timeToMinutes } from './dateUtils.js';

export interface OccupiedSlot {
  startTime: string;
  endTime: string;
  type: 'group' | 'individual' | 'run';
  groupType?: string;
  slotId?: number;
  athleteCount?: number;
}

/**
 * Проверка конфликтов расписания.
 * Запрещает пересечение с групповыми, прогонами и другими индивидуальными тренировками.
 */
export function checkConflict(
  location: LocationId,
  dayOfWeek: number,
  startTime: string,
  endTime: string,
  occupiedSlots: OccupiedSlot[],
  excludeSlotId?: number,
  groupOverrides?: Array<{ dayOfWeek: number; startTime: string; endTime: string }>
): boolean {
  const fixedList = groupOverrides ?? FIXED_GROUP_TRAININGS[location];
  for (const fixed of fixedList) {
    if (fixed.dayOfWeek === dayOfWeek) {
      if (timesOverlap(startTime, endTime, fixed.startTime, fixed.endTime)) {
        return true;
      }
    }
  }

  for (const slot of occupiedSlots) {
    if (excludeSlotId && slot.slotId === excludeSlotId) continue;
    if (timesOverlap(startTime, endTime, slot.startTime, slot.endTime)) {
      return true;
    }
  }

  return false;
}

/** Вычислить время окончания индивидуальной тренировки */
export function getIndividualEndTime(startTime: string): string {
  return addMinutes(startTime, INDIVIDUAL_DURATION_MINUTES);
}

/** Получить фиксированные занятия для дня недели на площадке */
export function getFixedForDay(location: LocationId, dayOfWeek: number) {
  return FIXED_GROUP_TRAININGS[location].filter((t) => t.dayOfWeek === dayOfWeek);
}

/** Определить тип индивидуальной тренировки */
export function getIndividualType(athleteCount: number): string {
  return athleteCount >= 2 ? 'ИНД' : 'ИНД/СОЛО';
}

/** Сортировка записей по времени */
export function sortByTime<T extends { startTime: string }>(entries: T[]): T[] {
  return [...entries].sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
}

/** CSS-класс фона для типа тренировки */
export function getTypeColorClass(type: string): string {
  if (type === 'ИНД') return 'bg-white';
  if (type === 'ИНД/СОЛО') return 'bg-yellow-100';
  if (type === 'Прогон') return 'bg-green-100';
  if (type.startsWith('ГР')) return 'bg-blue-100';
  if (type === 'КОНФЛИКТ') return 'bg-red-200';
  return 'bg-white';
}
