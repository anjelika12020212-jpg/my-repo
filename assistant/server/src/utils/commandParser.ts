import { ParsedCommand } from '../models/types.js';
import {
  parseDayOfWeek,
  parseTimeFlexible,
  parseDate,
  parseNaturalDate,
  dateToDayOfWeek,
  toISODate,
} from './dateUtils.js';
import { parseTimeAndNote, parseTrainingNoteKeyword, rejectGroupNoteInInput } from './noteUtils.js';
import { NOTE_KEYWORD_PATTERN, DAY_NAME_PATTERN, MONTH_NAMES_GENITIVE } from '../config/constants.js';

const DAY_PATTERN = DAY_NAME_PATTERN;
const DAY_TIME_RE = new RegExp(`^(${DAY_PATTERN})\\s+(.+)$`, 'i');
const NAME_PATTERN = '[а-яёА-ЯЁ-]+(?:а|ого|ев|ова|ин)?';

const MONTHS_PATTERN = Object.keys(MONTH_NAMES_GENITIVE).join('|');
/** День недели или дата «день месяц год» */
const SCHEDULE_PATTERN = `(?:${DAY_PATTERN}|\\d{1,2}\\s+(?:${MONTHS_PATTERN})\\s+\\d{4}|\\d{1,2}\\s+\\d{1,2}\\s+\\d{4}|\\d{1,2}\\.\\d{1,2}\\.\\d{4})`;

const PERIOD_RANGE_PATTERN = '(\\d{2}\\.\\d{2}\\.\\d{4})[–\\-](\\d{2}\\.\\d{2}\\.\\d{4})';
/** Суффикс периода: «за период», «период» или сразу даты */
const PERIOD_SUFFIX_PATTERN = `(?:(?:за\\s+)?период\\s+)?${PERIOD_RANGE_PATTERN}`;

function parsePeriodRange(fromRaw: string, toRaw: string): { from: string; to: string } | { error: string } {
  const from = parseDate(fromRaw);
  const to = parseDate(toRaw);
  if (!from || !to) return { error: 'Неверный формат даты в периоде.' };
  if (from > to) return { error: 'Начальная дата периода позже конечной.' };
  return { from: fromRaw, to: toRaw };
}

/** Нормализовать ссылку на спортсмена из команды расписания */
function formatAthleteScheduleNameRef(raw: string): string {
  const trimmed = raw.trim();
  const twoWords = trimmed.match(/^([а-яёА-ЯЁ-]+)\s+([а-яёА-ЯЁ-]+)$/i);
  if (twoWords) {
    return `${capitalize(twoWords[1])} ${capitalize(twoWords[2])}`;
  }
  return trimmed.split(/\s+/)[0] ?? '';
}

/** Разбор «Показать расписание …» с гибким указанием периода */
function parseAthleteScheduleCommand(text: string): ParsedCommand | { error: string } | null {
  if (!/^показать\s+расписание\s+/i.test(text)) return null;

  const body = text.replace(/^показать\s+расписание\s+/i, '').trim();
  const periodMatch = body.match(new RegExp(`^(.+?)\\s+${PERIOD_SUFFIX_PATTERN}$`, 'i'));
  if (!periodMatch) {
    return {
      error:
        'Укажите спортсмена (имя или «Фамилия Имя») и период ДД.ММ.ГГГГ–ДД.ММ.ГГГГ (можно «за период» или «период»).',
    };
  }

  const nameRef = formatAthleteScheduleNameRef(periodMatch[1]);
  if (!nameRef) return { error: 'Укажите имя или фамилию и имя спортсмена.' };

  const period = parsePeriodRange(periodMatch[2], periodMatch[3]);
  if ('error' in period) return period;

  return { action: 'athlete_schedule_period', nameRef, from: period.from, to: period.to };
}

const COMMAND_VERBS = /^(изменить|удалить|перенести|показать)\b/i;

/**
 * Парсер команд на естественном языке (русский).
 * Разбирает пользовательский ввод и возвращает структурированную команду.
 */
export function parseCommand(input: string): ParsedCommand | { error: string } {
  const text = input.trim();
  if (!text) {
    return { error: 'Введите команду.' };
  }

  // История: прошлая неделя
  if (/^показать\s+прошлую\s+неделю$/i.test(text)) {
    return { action: 'history_week' };
  }

  // История: прошлый месяц
  if (/^показать\s+прошлый\s+месяц$/i.test(text)) {
    return { action: 'history_month' };
  }

  // История: период
  const periodMatch = text.match(new RegExp(`^показать\\s+период\\s+${PERIOD_RANGE_PATTERN}$`, 'i'));
  if (periodMatch) {
    const period = parsePeriodRange(periodMatch[1], periodMatch[2]);
    if ('error' in period) return period;
    return { action: 'history_period', from: period.from, to: period.to };
  }

  // Расписание спортсмена за период
  const athleteScheduleParsed = parseAthleteScheduleCommand(text);
  if (athleteScheduleParsed) return athleteScheduleParsed;

  const addParsed = parseAddCommand(text);
  if (addParsed) {
    if ('error' in addParsed) return addParsed;
    return addParsed;
  }

  // Изменить примечание
  const changeNoteMatch = text.match(
    new RegExp(
      `^изменить\\s+примечание\\s+(?:для\\s+)?(${NAME_PATTERN})(?:\\s+(${DAY_PATTERN})\\s+(.+?))?\\s+на\\s+(${NOTE_KEYWORD_PATTERN})$`,
      'i'
    )
  );
  if (changeNoteMatch) {
    const note = parseTrainingNoteKeyword(changeNoteMatch[4]);
    if (!note) return { error: 'Для индивидуальных занятий доступно только примечание ВСЕГДА.' };

    let dayOfWeek: number | undefined;
    let startTime: string | undefined;
    if (changeNoteMatch[2] && changeNoteMatch[3]) {
      const dayTime = parseDayAndTime(`${changeNoteMatch[2]} ${changeNoteMatch[3]}`);
      if (!dayTime) return { error: 'Неверный день или время.' };
      dayOfWeek = dayTime.day;
      startTime = dayTime.time;
    }

    return {
      action: 'change_note',
      lastName: normalizeSearchName(changeNoteMatch[1]),
      note,
      dayOfWeek,
      startTime,
    };
  }

  // Удалить примечание
  const clearNoteMatch = text.match(
    new RegExp(
      `^удалить\\s+примечание\\s+(?:для\\s+)?(${NAME_PATTERN})(?:\\s+(${DAY_PATTERN})\\s+(.+))?$`,
      'i'
    )
  );
  if (clearNoteMatch) {
    let dayOfWeek: number | undefined;
    let startTime: string | undefined;
    if (clearNoteMatch[2] && clearNoteMatch[3]) {
      const dayTime = parseDayAndTime(`${clearNoteMatch[2]} ${clearNoteMatch[3]}`);
      if (!dayTime) return { error: 'Неверный день или время.' };
      dayOfWeek = dayTime.day;
      startTime = dayTime.time;
    }
    return {
      action: 'clear_note',
      lastName: normalizeSearchName(clearNoteMatch[1]),
      dayOfWeek,
      startTime,
    };
  }

  // Изменить время (тот же день) — одного или двух спортсменов
  const changeTimeMatch = text.match(
    new RegExp(
      `^изменить\\s+время\\s+(.+?)\\s+(${DAY_PATTERN})\\s+(.+?)\\s+на\\s+(.+)$`,
      'i'
    )
  );
  if (changeTimeMatch) {
    const athletes = parseAthletesList(changeTimeMatch[1]);
    if (!athletes || athletes.length === 0 || athletes.length > 2) {
      return { error: 'Укажите одного или двух спортсменов.' };
    }
    const day = parseDayOfWeek(changeTimeMatch[2]);
    const fromTime = parseTimeFlexible(changeTimeMatch[3]);
    const toTime = parseTimeFlexible(changeTimeMatch[4]);
    if (!day || !fromTime || !toTime) return { error: 'Неверный день или время.' };
    return { action: 'change_time', athletes, dayOfWeek: day, fromTime, toTime };
  }

  // Изменить (день и время) — одного или двух спортсменов
  const changeMatch = text.match(
    new RegExp(
      `^изменить\\s+(.+?)\\s+(${DAY_PATTERN})\\s+(.+?)\\s+на\\s+(${DAY_PATTERN})\\s+(.+)$`,
      'i'
    )
  );
  if (changeMatch) {
    const athletes = parseAthletesList(changeMatch[1]);
    if (!athletes || athletes.length === 0 || athletes.length > 2) {
      return { error: 'Укажите одного или двух спортсменов.' };
    }
    const fromDay = parseDayOfWeek(changeMatch[2]);
    const toDay = parseDayOfWeek(changeMatch[4]);
    const fromTime = parseTimeFlexible(changeMatch[3]);
    const toTime = parseTimeFlexible(changeMatch[5]);
    if (!fromDay || !toDay || !fromTime || !toTime) return { error: 'Неверный день или время.' };
    return { action: 'change', athletes, fromDay, fromTime, toDay, toTime };
  }

  // Перенести — одного или двух спортсменов
  const moveMatch = text.match(
    new RegExp(
      `^перенести\\s+(.+?)\\s+(${DAY_PATTERN})\\s+(.+?)\\s+на\\s+(${DAY_PATTERN})\\s+(.+)$`,
      'i'
    )
  );
  if (moveMatch) {
    const athletes = parseAthletesList(moveMatch[1]);
    if (!athletes || athletes.length === 0 || athletes.length > 2) {
      return { error: 'Укажите одного или двух спортсменов.' };
    }
    const fromDay = parseDayOfWeek(moveMatch[2]);
    const toDay = parseDayOfWeek(moveMatch[4]);
    const fromTime = parseTimeFlexible(moveMatch[3]);
    const toTime = parseTimeFlexible(moveMatch[5]);
    if (!fromDay || !toDay || !fromTime || !toTime) return { error: 'Неверный день или время.' };
    return { action: 'move', athletes, fromDay, fromTime, toDay, toTime };
  }

  // Изменить признак ВСЕГДА
  const alwaysMatch = text.match(/^изменить\s+признак\s+всегда\s+для\s+([а-яёА-ЯЁ-]+(?:а|ого|ев|ова|ин)?)$/i);
  if (alwaysMatch) {
    return { action: 'toggle_always', lastName: normalizeSearchName(alwaysMatch[1]) };
  }

  // Изменить фамилию
  const renameSimpleMatch = text.match(
    /^изменить\s+фамилию\s+([а-яёА-ЯЁ-]+(?:а|ого|ев|ова|ин)?)\s+на\s+([а-яёА-ЯЁ-]+)$/i
  );
  if (renameSimpleMatch) {
    return {
      action: 'change_name',
      lastName: normalizeSearchName(renameSimpleMatch[1]),
      newLastName: capitalize(renameSimpleMatch[2]),
      newFirstName: '',
    };
  }

  const renameMatch = text.match(
    /^изменить\s+фамилию\s+([а-яёА-ЯЁ-]+)\s+([а-яёА-ЯЁ-]+)\s+на\s+([а-яёА-ЯЁ-]+)(?:\s+([а-яёА-ЯЁ-]+))?$/i
  );
  if (renameMatch) {
    return {
      action: 'change_name',
      lastName: capitalize(renameMatch[1]),
      newLastName: capitalize(renameMatch[3]),
      newFirstName: renameMatch[4] ? capitalize(renameMatch[4]) : capitalize(renameMatch[2]),
    };
  }

  // Удалить постоянную тренировку
  const deleteRecurringMatch = text.match(/^удалить\s+постоянную\s+тренировку\s+([а-яёА-ЯЁ-]+(?:а|ого|ев|ова|ин)?)$/i);
  if (deleteRecurringMatch) {
    return {
      action: 'delete',
      lastName: normalizeSearchName(deleteRecurringMatch[1]),
      isRecurring: true,
    };
  }

  // Удалить с днём и временем
  const deleteSpecificMatch = text.match(
    new RegExp(`^удалить\\s+([а-яёА-ЯЁ-]+(?:а|ого|ев|ова|ин)?)\\s+(${DAY_PATTERN})\\s+(.+)$`, 'i')
  );
  if (deleteSpecificMatch) {
    const dayTime = parseDayAndTime(`${deleteSpecificMatch[2]} ${deleteSpecificMatch[3]}`);
    if (!dayTime) return { error: 'Неверный день или время.' };
    return {
      action: 'delete',
      lastName: normalizeSearchName(deleteSpecificMatch[1]),
      dayOfWeek: dayTime.day,
      startTime: dayTime.time,
    };
  }

  // Удалить все тренировки спортсмена
  const deleteAllMatch = text.match(/^удалить\s+([а-яёА-ЯЁ-]+(?:а|ого|ев|ова|ин)?)$/i);
  if (deleteAllMatch) {
    return { action: 'delete', lastName: normalizeSearchName(deleteAllMatch[1]) };
  }

  return { error: 'Команда не распознана. Попробуйте ещё раз.' };
}

/** Разбор команды добавления (с «Добавить» или без) */
function parseAddCommand(text: string): ParsedCommand | { error: string } | null {
  let body = text.trim();
  const hasPrefix = /^добавить\s+/i.test(body);

  if (hasPrefix) {
    body = body.replace(/^добавить\s+/i, '');
  } else if (COMMAND_VERBS.test(body)) {
    return null;
  }

  const scheduleRe = new RegExp(`\\s+(${SCHEDULE_PATTERN})\\s+`, 'i');
  const scheduleMatch = body.match(scheduleRe);
  if (!scheduleMatch || scheduleMatch.index === undefined) return null;

  const athletesRaw = body.slice(0, scheduleMatch.index).trim();
  const scheduleRaw = scheduleMatch[1];
  const timePart = body.slice(scheduleMatch.index + scheduleMatch[0].length).trim();

  const athletes = parseAthletesList(athletesRaw);
    if (!athletes) {
    return hasPrefix
      ? { error: 'Укажите имя или фамилию и имя спортсмена (до двух через запятую или «и»).' }
      : null;
  }
  if (athletes.length > 2) {
    return { error: 'В одной команде можно указать не более двух спортсменов.' };
  }

  const schedule = parseScheduleToken(scheduleRaw);
  if (!schedule) {
    const maybeDate = parseNaturalDate(scheduleRaw);
  if (maybeDate && dateToDayOfWeek(maybeDate) === 7) {
      return { error: 'Воскресенье не является рабочим днём.' };
    }
    return { error: 'Неверный день недели или дата.' };
  }

  const groupNoteError = rejectGroupNoteInInput(timePart);
  if (groupNoteError) return { error: groupNoteError };

  const { time, note } = parseTimeAndNote(timePart);
  if (!time) return { error: 'Неверный формат времени.' };

  return {
    action: 'add',
    athletes,
    dayOfWeek: schedule.dayOfWeek,
    startTime: time,
    note,
    targetDate: schedule.targetDate,
  };
}

/** Разбор дня недели или конкретной даты */
function parseScheduleToken(token: string): { dayOfWeek: number; targetDate?: string } | null {
  const day = parseDayOfWeek(token);
  if (day) {
    return { dayOfWeek: day };
  }

  const date = parseNaturalDate(token);
  if (!date) return null;

  const dayOfWeek = dateToDayOfWeek(date);
  if (dayOfWeek === 7) {
    return null;
  }

  return { dayOfWeek, targetDate: toISODate(date) };
}

/** Разбор списка спортсменов */
function parseAthletesList(raw: string): Array<{ lastName: string; firstName: string }> | null {
  const parts = raw
    .split(/\s*,\s*|\s+и\s+/i)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 0) return null;

  const athletes: Array<{ lastName: string; firstName: string }> = [];
  for (const part of parts) {
    const fullName = part.match(/^([а-яёА-ЯЁ-]+)\s+([а-яёА-ЯЁ-]+)$/i);
    if (fullName) {
      athletes.push({
        lastName: capitalize(fullName[1]),
        firstName: capitalize(fullName[2]),
      });
      continue;
    }
    const firstOnly = part.match(/^([а-яёА-ЯЁ-]+)$/i);
    if (firstOnly) {
      athletes.push({ lastName: '', firstName: capitalize(firstOnly[1]) });
      continue;
    }
    return null;
  }
  return athletes;
}

function parseDayAndTime(value: string): { day: number; time: string } | null {
  const match = value.trim().match(DAY_TIME_RE);
  if (!match) return null;
  const day = parseDayOfWeek(match[1]);
  const time = parseTimeFlexible(match[2]);
  if (!day || !time) return null;
  return { day, time };
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

function normalizeSearchName(name: string): string {
  let n = name.trim();
  const lower = n.toLowerCase();
  if (lower.endsWith('ова') || lower.endsWith('ева') || lower.endsWith('ина')) {
    n = n.slice(0, -1);
  } else if (lower.endsWith('ого') || lower.endsWith('ому')) {
    n = n.slice(0, -2) + (lower.endsWith('ого') ? 'ий' : 'ий');
    if (n.endsWith('ий')) n = n.slice(0, -2) + 'ов';
  } else if (lower.endsWith('а') && n.length > 3) {
    n = n.slice(0, -1);
  }
  return capitalize(n);
}

export { parseAthletesList, parseDayAndTime, parseAddCommand, parseScheduleToken };
