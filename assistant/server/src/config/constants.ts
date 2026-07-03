/** Идентификаторы площадок */
export type LocationId = 'putilkovo' | 'rokossovskogo';

export const LOCATIONS: Record<LocationId, { title: string; path: string }> = {
  putilkovo: { title: 'РАСПИСАНИЕ ПУТИЛКОВО', path: '/putilkovo' },
  rokossovskogo: { title: 'РАСПИСАНИЕ РОКОСОВСКОГО', path: '/rokossovskogo' },
};

export function isValidLocation(value: string): value is LocationId {
  return value === 'putilkovo' || value === 'rokossovskogo';
}

/** Конфигурация постоянных групповых тренировок и прогонов */
export interface FixedTrainingConfig {
  type: string;
  dayOfWeek: number; // 1=Пн ... 6=Сб
  startTime: string;
  endTime: string;
  note: string;
}

/** Шаблоны групповых занятий по площадкам */
export const FIXED_GROUP_TRAININGS: Record<LocationId, FixedTrainingConfig[]> = {
  putilkovo: [
    { type: 'ГР.СТ-LA', dayOfWeek: 3, startTime: '17:00', endTime: '18:00', note: 'Групповая' },
    { type: 'ГР.МЛ-LA', dayOfWeek: 3, startTime: '19:00', endTime: '20:00', note: 'Групповая' },
    { type: 'ГР.СТ-ST', dayOfWeek: 5, startTime: '17:00', endTime: '18:00', note: 'Групповая' },
    { type: 'ГР.МЛ-ST', dayOfWeek: 5, startTime: '19:00', endTime: '20:00', note: 'Групповая' },
    { type: 'Прогон', dayOfWeek: 6, startTime: '10:00', endTime: '11:30', note: 'Прогон' },
  ],
  rokossovskogo: [
    { type: 'ГР.СТ-LA', dayOfWeek: 2, startTime: '17:00', endTime: '18:00', note: 'Групповая' },
    { type: 'ГР.МЛ-LA', dayOfWeek: 2, startTime: '19:00', endTime: '20:00', note: 'Групповая' },
    { type: 'ГР.СТ-ST', dayOfWeek: 4, startTime: '17:00', endTime: '18:00', note: 'Групповая' },
    { type: 'ГР.МЛ-ST', dayOfWeek: 4, startTime: '19:00', endTime: '20:00', note: 'Групповая' },
    { type: 'Прогон', dayOfWeek: 6, startTime: '18:00', endTime: '19:30', note: 'Прогон' },
  ],
};

/** Продолжительность индивидуальной тренировки в минутах */
export const INDIVIDUAL_DURATION_MINUTES = 45;

/** Максимум спортсменов в одном слоте */
export const MAX_ATHLETES_PER_SLOT = 2;

/** Рабочие дни для индивидуальных тренировок (1=Пн ... 6=Сб) */
export const WORK_DAYS = [1, 2, 3, 4, 5, 6];

/** Все дни для отображения (1=Пн ... 7=Вс) */
export const DISPLAY_DAYS = [1, 2, 3, 4, 5, 6, 7];

export const DAY_NAMES: Record<number, string> = {
  1: 'ПОНЕДЕЛЬНИК',
  2: 'ВТОРНИК',
  3: 'СРЕДА',
  4: 'ЧЕТВЕРГ',
  5: 'ПЯТНИЦА',
  6: 'СУББОТА',
  7: 'ВОСКРЕСЕНЬЕ',
};

export const DAY_NAMES_LOWER: Record<string, number> = {
  понедельник: 1,
  вторник: 2,
  среда: 3,
  четверг: 4,
  пятница: 5,
  суббота: 6,
  воскресенье: 7,
};

/** Месяцы в родительном падеже */
export const MONTH_NAMES_GENITIVE: Record<string, number> = {
  января: 1,
  февраля: 2,
  марта: 3,
  апреля: 4,
  мая: 5,
  июня: 6,
  июля: 7,
  августа: 8,
  сентября: 9,
  октября: 10,
  ноября: 11,
  декабря: 12,
};

/** Ключевое слово примечания для индивидуальных занятий */
export const NOTE_KEYWORD_PATTERN = 'всегда';

/** Паттерн дня недели для команд */
export const DAY_NAME_PATTERN = 'понедельник|вторник|среда|четверг|пятница|суббота|воскресенье';
