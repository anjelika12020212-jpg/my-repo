import { DAY_NAMES, DAY_NAMES_LOWER, DISPLAY_DAYS, MONTH_NAMES_GENITIVE } from '../config/constants.js';

/** Получить понедельник недели для заданной даты */
export function getWeekStart(date: Date = new Date()): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Форматировать дату как DD.MM.YYYY */
export function formatDate(date: Date): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

/** Форматировать дату как YYYY-MM-DD для БД (локальная timezone) */
export function toISODate(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/** Получить дату для дня недели в рамках недели, начинающейся с weekStart (7=Вс) */
export function getDateForDayOfWeek(weekStart: Date, dayOfWeek: number): Date {
  const d = new Date(weekStart);
  d.setDate(d.getDate() + (dayOfWeek === 7 ? 6 : dayOfWeek - 1));
  return d;
}

/** Получить все даты недели для отображения (Пн–Вс) */
export function getWeekDates(weekStart: Date): Map<number, Date> {
  const map = new Map<number, Date>();
  for (const day of DISPLAY_DAYS) {
    map.set(day, getDateForDayOfWeek(weekStart, day));
  }
  return map;
}

/** Добавить минуты к времени HH:MM */
export function addMinutes(time: string, minutes: number): string {
  const [h, m] = time.split(':').map(Number);
  const total = h * 60 + m + minutes;
  const nh = Math.floor(total / 60) % 24;
  const nm = total % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
}

/** Преобразовать время в минуты от полуночи */
export function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

/** Проверить пересечение двух временных интервалов */
export function timesOverlap(
  start1: string,
  end1: string,
  start2: string,
  end2: string
): boolean {
  const s1 = timeToMinutes(start1);
  const e1 = timeToMinutes(end1);
  const s2 = timeToMinutes(start2);
  const e2 = timeToMinutes(end2);
  return s1 < e2 && s2 < e1;
}

/** Преобразовать Date в номер дня (1=Пн ... 7=Вс) */
export function dateToDayOfWeek(date: Date): number {
  const jsDay = date.getDay();
  return jsDay === 0 ? 7 : jsDay;
}

/** Ближайший предстоящий день недели (включая сегодня) */
export function getNearestDateForDayOfWeek(dayOfWeek: number, from: Date = new Date()): Date {
  const start = new Date(from);
  start.setHours(0, 0, 0, 0);
  const current = dateToDayOfWeek(start);
  if (current === 7) {
    const result = new Date(start);
    result.setDate(result.getDate() + (dayOfWeek === 7 ? 0 : dayOfWeek));
    return result;
  }
  let diff = dayOfWeek - current;
  if (diff < 0) diff += 7;
  const result = new Date(start);
  result.setDate(result.getDate() + diff);
  return result;
}

/**
 * Парсинг даты: «5 июля 2026», «05 07 2026», «05.07.2026»
 */
export function parseNaturalDate(str: string): Date | null {
  const s = str.trim().toLowerCase().replace(/\s+/g, ' ');

  const monthsPattern = Object.keys(MONTH_NAMES_GENITIVE).join('|');
  let match = s.match(new RegExp(`^(\\d{1,2})\\s+(${monthsPattern})\\s+(\\d{4})$`));
  if (match) {
    const day = Number(match[1]);
    const month = MONTH_NAMES_GENITIVE[match[2]];
    const year = Number(match[3]);
    const d = new Date(year, month - 1, day);
    if (d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day) return d;
    return null;
  }

  match = s.match(/^(\d{1,2})\s+(\d{1,2})\s+(\d{4})$/);
  if (match) {
    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = Number(match[3]);
    const d = new Date(year, month - 1, day);
    if (d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day) return d;
    return null;
  }

  match = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (match) {
    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = Number(match[3]);
    const d = new Date(year, month - 1, day);
    if (d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day) return d;
    return null;
  }

  return parseDate(str.replace(/-/g, '.'));
}

/** Получить номер дня недели по русскому названию */
export function parseDayOfWeek(day: string): number | null {
  const normalized = day.toLowerCase().trim();
  return DAY_NAMES_LOWER[normalized] ?? null;
}

/** Получить заголовок дня */
export function getDayHeader(dayOfWeek: number, date: Date): string {
  return `${DAY_NAMES[dayOfWeek]} (${formatDate(date)})`;
}

/** Парсинг даты DD.MM.YYYY */
export function parseDate(str: string): Date | null {
  const match = str.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  if (!match) return null;
  const [, dd, mm, yyyy] = match;
  const d = new Date(Number(yyyy), Number(mm) - 1, Number(dd));
  if (isNaN(d.getTime())) return null;
  return d;
}

/** Парсинг времени HH:MM */
export function parseTime(str: string): string | null {
  const match = str.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  return formatTime(Number(match[1]), Number(match[2]));
}

/** Нормализовать часы и минуты в HH:MM */
function formatTime(h: number, m: number): string | null {
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Парсинг времени в разных форматах:
 * 9:00, 09:00, 9-00, 9.00, 9 часов 00 минут, 9 часов
 */
export function parseTimeFlexible(str: string): string | null {
  const s = str.trim().toLowerCase().replace(/\s+/g, ' ');

  let match = s.match(/^(\d{1,2})\s+час(?:ов|а)?\s+(\d{1,2})\s+минут(?:ы|а)?$/);
  if (match) return formatTime(Number(match[1]), Number(match[2]));

  match = s.match(/^(\d{1,2})\s+час(?:ов|а)?$/);
  if (match) return formatTime(Number(match[1]), 0);

  match = s.match(/^(\d{1,2})[:.\-](\d{2})$/);
  if (match) return formatTime(Number(match[1]), Number(match[2]));

  return parseTime(s);
}
