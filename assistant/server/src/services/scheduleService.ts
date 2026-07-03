import { getDb } from '../db/database.js';
import {
  DaySchedule,
  HistoryEntry,
  ScheduleEntry,
  ApiResponse,
  ParsedCommand,
  TrainingNote,
} from '../models/types.js';
import { athleteRepo, formatAthleteName } from './athleteService.js';
import type { Athlete } from '../models/types.js';
import {
  getWeekStart,
  getWeekDates,
  getDayHeader,
  toISODate,
  formatDate,
  parseDate,
  getDateForDayOfWeek,
  getNearestDateForDayOfWeek,
  dateToDayOfWeek,
} from '../utils/dateUtils.js';
import {
  checkConflict,
  getIndividualEndTime,
  getIndividualType,
  sortByTime,
  getFixedForDay,
  OccupiedSlot,
} from '../utils/conflictChecker.js';
import { DISPLAY_DAYS, MAX_ATHLETES_PER_SLOT, LocationId } from '../config/constants.js';
import { getSlotNoteDisplay, isAlwaysNote, rejectGroupNoteInInput, sanitizeStoredNote } from '../utils/noteUtils.js';
import { undoService } from './undoService.js';

/**
 * Основной сервис управления расписанием.
 * Обрабатывает команды, формирует недельное расписание, управляет историей.
 */
export class ScheduleService {
  private currentWeekStart: Date;
  private readonly location: LocationId;

  constructor(location: LocationId) {
    this.location = location;
    this.currentWeekStart = getWeekStart();
    this.ensureRecurringForWeek(this.currentWeekStart);
  }

  getLocation(): LocationId {
    return this.location;
  }

  /** Получить начало текущей недели */
  getCurrentWeekStart(): Date {
    return this.currentWeekStart;
  }

  /** Установить неделю для отображения */
  setWeekStart(date: Date): void {
    this.currentWeekStart = getWeekStart(date);
    this.ensureRecurringForWeek(this.currentWeekStart);
  }

  /** Записать изменение в лог */
  private logChange(action: string, details: string, athlete = '', oldValue = '', newValue = ''): void {
    const db = getDb();
    db.prepare(
      'INSERT INTO change_log (location, action, athlete, old_value, new_value, details) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(this.location, action, athlete, oldValue, newValue, details);
  }

  /** Применить постоянные (ВСЕГДА) тренировки на неделю */
  ensureRecurringForWeek(weekStart: Date): void {
    const db = getDb();
    const recurring = db.prepare('SELECT * FROM recurring_trainings WHERE location = ?').all(this.location) as Array<{
      id: number;
      day_of_week: number;
      start_time: string;
      end_time: string;
    }>;

    for (const rec of recurring) {
      const date = getDateForDayOfWeek(weekStart, rec.day_of_week);
      const isoDate = toISODate(date);

      const existing = db
        .prepare('SELECT id FROM training_slots WHERE location = ? AND date = ? AND start_time = ?')
        .get(this.location, isoDate, rec.start_time) as { id: number } | undefined;

      if (!existing) {
        const result = db
          .prepare(
            'INSERT INTO training_slots (location, date, day_of_week, start_time, end_time, is_always, note, recurring_id) VALUES (?, ?, ?, ?, ?, 1, ?, ?)'
          )
          .run(this.location, isoDate, rec.day_of_week, rec.start_time, rec.end_time, 'ВСЕГДА', rec.id);

        const slotId = Number(result.lastInsertRowid);
        const athletes = db
          .prepare('SELECT athlete_id FROM recurring_training_athletes WHERE recurring_id = ?')
          .all(rec.id) as Array<{ athlete_id: number }>;

        for (const a of athletes) {
          db.prepare('INSERT INTO slot_athletes (slot_id, athlete_id) VALUES (?, ?)').run(
            slotId,
            a.athlete_id
          );
        }
      }
    }
  }

  /** Получить занятые слоты для дня */
  private getOccupiedSlots(dayOfWeek: number, date: string, excludeSlotId?: number): OccupiedSlot[] {
    const db = getDb();
    const slots = db
      .prepare('SELECT id, start_time, end_time FROM training_slots WHERE location = ? AND date = ?')
      .all(this.location, date) as Array<{ id: number; start_time: string; end_time: string }>;

    return slots
      .filter((s) => !excludeSlotId || s.id !== excludeSlotId)
      .map((s) => {
        const count = (
          db.prepare('SELECT COUNT(*) as c FROM slot_athletes WHERE slot_id = ?').get(s.id) as {
            c: number;
          }
        ).c;
        return {
          startTime: s.start_time,
          endTime: s.end_time,
          type: 'individual' as const,
          slotId: s.id,
          athleteCount: count,
        };
      });
  }

  /** Добавить спортсмена в расписание */
  addAthlete(
    lastName: string,
    firstName: string,
    dayOfWeek: number,
    startTime: string,
    note: TrainingNote | null = null,
    targetDate?: string
  ): ApiResponse {
    const athlete = athleteRepo.findOrCreate(lastName, firstName);

    let date: Date;
    if (targetDate) {
      date = new Date(targetDate + 'T00:00:00');
      if (dateToDayOfWeek(date) === 7) {
        return { success: false, message: 'Воскресенье не является рабочим днём.' };
      }
    } else {
      date = getNearestDateForDayOfWeek(dayOfWeek);
    }

    // Показать неделю, в которую попадает тренировка
    this.setWeekStart(date);

    const isoDate = toISODate(date);
    const actualDayOfWeek = dateToDayOfWeek(date);
    const endTime = getIndividualEndTime(startTime);
    const isAlways = isAlwaysNote(note);
    const noteValue = note ?? '';

    if (rejectGroupNoteInInput(note ?? '')) {
      return { success: false, message: rejectGroupNoteInInput(note ?? '')! };
    }

    const db = getDb();

    // Проверить существующий слот
    const existingSlot = db
      .prepare('SELECT id FROM training_slots WHERE location = ? AND date = ? AND start_time = ?')
      .get(this.location, isoDate, startTime) as { id: number } | undefined;

    if (existingSlot) {
      const slotMeta = db
        .prepare('SELECT is_always, recurring_id FROM training_slots WHERE id = ?')
        .get(existingSlot.id) as { is_always: number; recurring_id: number | null };

      const count = (
        db
          .prepare('SELECT COUNT(*) as c FROM slot_athletes WHERE slot_id = ?')
          .get(existingSlot.id) as { c: number }
      ).c;

      if (count >= MAX_ATHLETES_PER_SLOT) {
        return {
          success: false,
          message: 'Время занято, выберите другое свободное время',
        };
      }

      const alreadyIn = db
        .prepare('SELECT 1 FROM slot_athletes WHERE slot_id = ? AND athlete_id = ?')
        .get(existingSlot.id, athlete.id);
      if (alreadyIn) {
        return { success: false, message: 'Спортсмен уже записан на это время.' };
      }

      db.prepare('INSERT INTO slot_athletes (slot_id, athlete_id) VALUES (?, ?)').run(
        existingSlot.id,
        athlete.id
      );

      if (slotMeta.recurring_id) {
        db.prepare(
          'INSERT OR IGNORE INTO recurring_training_athletes (recurring_id, athlete_id) VALUES (?, ?)'
        ).run(slotMeta.recurring_id, athlete.id);
      } else if (isAlways) {
        const recResult = db
          .prepare(
            'INSERT INTO recurring_trainings (location, day_of_week, start_time, end_time) VALUES (?, ?, ?, ?)'
          )
          .run(this.location, actualDayOfWeek, startTime, endTime);
        const recurringId = Number(recResult.lastInsertRowid);
        db.prepare('INSERT INTO recurring_training_athletes (recurring_id, athlete_id) VALUES (?, ?)').run(
          recurringId,
          athlete.id
        );
        db.prepare('UPDATE training_slots SET is_always = 1, note = ?, recurring_id = ? WHERE id = ?').run(
          'ВСЕГДА',
          recurringId,
          existingSlot.id
        );
      } else if (note) {
        db.prepare('UPDATE training_slots SET note = ? WHERE id = ?').run(noteValue, existingSlot.id);
      }
    } else {
      const occupied = this.getOccupiedSlots(actualDayOfWeek, isoDate);
      if (checkConflict(this.location, actualDayOfWeek, startTime, endTime, occupied)) {
        return { success: false, message: 'Время занято. Выберите другое свободное время.' };
      }

      let recurringId: number | null = null;
      if (isAlways) {
        const recResult = db
          .prepare(
            'INSERT INTO recurring_trainings (location, day_of_week, start_time, end_time) VALUES (?, ?, ?, ?)'
          )
          .run(this.location, actualDayOfWeek, startTime, endTime);
        recurringId = Number(recResult.lastInsertRowid);
        db.prepare('INSERT INTO recurring_training_athletes (recurring_id, athlete_id) VALUES (?, ?)').run(
          recurringId,
          athlete.id
        );
      }

      const slotResult = db
        .prepare(
          'INSERT INTO training_slots (location, date, day_of_week, start_time, end_time, is_always, note, recurring_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .run(this.location, isoDate, actualDayOfWeek, startTime, endTime, isAlways ? 1 : 0, noteValue, recurringId);

      db.prepare('INSERT INTO slot_athletes (slot_id, athlete_id) VALUES (?, ?)').run(
        Number(slotResult.lastInsertRowid),
        athlete.id
      );
    }

    this.logChange(
      'add',
      `${lastName} ${firstName} ${actualDayOfWeek} ${startTime}${note ? ` ${note}` : ''}`
    );
    return {
      success: true,
      message: `Спортсмен ${formatAthleteName(lastName, firstName)} добавлен на ${startTime}.`,
      schedule: this.buildSchedule(),
    };
  }

  /** Найти спортсмена по ссылке из команды */
  private resolveAthlete(nameRef: string): { athlete: Athlete } | { error: string } {
    return athleteRepo.resolveReference(nameRef);
  }

  /** Найти слот спортсмена */
  private findAthleteSlot(
    nameRef: string,
    dayOfWeek: number,
    startTime: string
  ): { slotId: number; athleteId: number } | null {
    const resolved = athleteRepo.resolveReference(nameRef);
    if ('error' in resolved) return null;
    const athlete = resolved.athlete;

    const date = getDateForDayOfWeek(this.currentWeekStart, dayOfWeek);
    const isoDate = toISODate(date);
    const db = getDb();

    const slot = db
      .prepare('SELECT id FROM training_slots WHERE location = ? AND date = ? AND start_time = ?')
      .get(this.location, isoDate, startTime) as { id: number } | undefined;
    if (!slot) return null;

    const inSlot = db
      .prepare('SELECT 1 FROM slot_athletes WHERE slot_id = ? AND athlete_id = ?')
      .get(slot.id, athlete.id);
    if (!inSlot) return null;

    return { slotId: slot.id, athleteId: athlete.id };
  }

  /** Найти слот спортсмена (с опциональным днём и временем) */
  private resolveAthleteSlot(
    lastName: string,
    dayOfWeek?: number,
    startTime?: string
  ): { slotId: number; athleteId: number; dayOfWeek: number; startTime: string; endTime: string } | null {
    if (dayOfWeek !== undefined && startTime) {
      const found = this.findAthleteSlot(lastName, dayOfWeek, startTime);
      if (!found) return null;
      const db = getDb();
      const slot = db
        .prepare('SELECT day_of_week, start_time, end_time FROM training_slots WHERE id = ?')
        .get(found.slotId) as { day_of_week: number; start_time: string; end_time: string };
      return { ...found, dayOfWeek: slot.day_of_week, startTime: slot.start_time, endTime: slot.end_time };
    }

    const resolved = this.resolveAthlete(lastName);
    if ('error' in resolved) return null;
    const athlete = resolved.athlete;

    const db = getDb();
    const row = db
      .prepare(
        `SELECT ts.id, ts.day_of_week, ts.start_time, ts.end_time
         FROM training_slots ts
         JOIN slot_athletes sa ON sa.slot_id = ts.id
         WHERE sa.athlete_id = ?
         ORDER BY ts.date, ts.start_time
         LIMIT 1`
      )
      .get(athlete.id) as
      | { id: number; day_of_week: number; start_time: string; end_time: string }
      | undefined;

    if (!row) return null;
    return {
      slotId: row.id,
      athleteId: athlete.id,
      dayOfWeek: row.day_of_week,
      startTime: row.start_time,
      endTime: row.end_time,
    };
  }

  /** Применить примечание к слоту */
  private applySlotNote(
    slotId: number,
    note: TrainingNote | null,
    dayOfWeek: number,
    startTime: string,
    endTime: string
  ): void {
    const db = getDb();
    const athleteIds = db
      .prepare('SELECT athlete_id FROM slot_athletes WHERE slot_id = ?')
      .all(slotId) as Array<{ athlete_id: number }>;

    const slotMeta = db
      .prepare('SELECT recurring_id FROM training_slots WHERE id = ?')
      .get(slotId) as { recurring_id: number | null };

    if (note === null) {
      if (slotMeta.recurring_id) {
        db.prepare('DELETE FROM recurring_training_athletes WHERE recurring_id = ?').run(
          slotMeta.recurring_id
        );
        db.prepare('DELETE FROM recurring_trainings WHERE id = ?').run(slotMeta.recurring_id);
      }
      db.prepare(
        'UPDATE training_slots SET is_always = 0, note = ?, recurring_id = NULL WHERE id = ?'
      ).run('', slotId);
      return;
    }

    if (note === 'ВСЕГДА') {
      let recurringId = slotMeta.recurring_id;
      if (!recurringId) {
        const recResult = db
          .prepare(
            'INSERT INTO recurring_trainings (location, day_of_week, start_time, end_time) VALUES (?, ?, ?, ?)'
          )
          .run(this.location, dayOfWeek, startTime, endTime);
        recurringId = Number(recResult.lastInsertRowid);
      } else {
        db.prepare('UPDATE recurring_trainings SET day_of_week = ?, start_time = ?, end_time = ? WHERE id = ?').run(
          dayOfWeek,
          startTime,
          endTime,
          recurringId
        );
      }
      for (const a of athleteIds) {
        db.prepare(
          'INSERT OR IGNORE INTO recurring_training_athletes (recurring_id, athlete_id) VALUES (?, ?)'
        ).run(recurringId, a.athlete_id);
      }
      db.prepare('UPDATE training_slots SET is_always = 1, note = ?, recurring_id = ? WHERE id = ?').run(
        'ВСЕГДА',
        recurringId,
        slotId
      );
      return;
    }

    if (slotMeta.recurring_id) {
      db.prepare('DELETE FROM recurring_training_athletes WHERE recurring_id = ?').run(
        slotMeta.recurring_id
      );
      db.prepare('DELETE FROM recurring_trainings WHERE id = ?').run(slotMeta.recurring_id);
    }
    db.prepare(
      'UPDATE training_slots SET is_always = 0, note = ?, recurring_id = NULL WHERE id = ?'
    ).run(note, slotId);
  }

  /** Изменить примечание тренировки */
  changeNote(
    nameRef: string,
    note: TrainingNote,
    dayOfWeek?: number,
    startTime?: string
  ): ApiResponse {
    const resolved = this.resolveAthlete(nameRef);
    if ('error' in resolved) return { success: false, message: resolved.error };

    const found = this.resolveAthleteSlot(nameRef, dayOfWeek, startTime);
    if (!found) return { success: false, message: 'Тренировка не найдена.' };

    this.applySlotNote(found.slotId, note, found.dayOfWeek, found.startTime, found.endTime);
    this.logChange('change_note', `${nameRef} -> ${note}`);
    return {
      success: true,
      message: `Примечание изменено на «${note}».`,
      schedule: this.buildSchedule(),
    };
  }

  /** Удалить примечание тренировки */
  clearNote(nameRef: string, dayOfWeek?: number, startTime?: string): ApiResponse {
    const resolved = this.resolveAthlete(nameRef);
    if ('error' in resolved) return { success: false, message: resolved.error };

    const found = this.resolveAthleteSlot(nameRef, dayOfWeek, startTime);
    if (!found) return { success: false, message: 'Тренировка не найдена.' };

    this.applySlotNote(found.slotId, null, found.dayOfWeek, found.startTime, found.endTime);
    this.logChange('clear_note', nameRef);
    return {
      success: true,
      message: 'Примечание удалено.',
      schedule: this.buildSchedule(),
    };
  }

  /** Найти общий слот спортсменов на дату и время */
  private findSharedSlot(
    athleteIds: number[],
    dayOfWeek: number,
    startTime: string
  ): { slotId: number; athleteIds: number[] } | null {
    const isoDate = toISODate(getDateForDayOfWeek(this.currentWeekStart, dayOfWeek));
    const db = getDb();
    let slotId: number | null = null;

    for (const athleteId of athleteIds) {
      const row = db
        .prepare(
          `SELECT ts.id FROM training_slots ts
           JOIN slot_athletes sa ON sa.slot_id = ts.id
           WHERE ts.date = ? AND ts.start_time = ? AND sa.athlete_id = ?`
        )
        .get(isoDate, startTime, athleteId) as { id: number } | undefined;
      if (!row) return null;
      if (slotId === null) slotId = row.id;
      if (slotId !== row.id) {
        return null;
      }
    }

    const allInSlot = db
      .prepare('SELECT athlete_id FROM slot_athletes WHERE slot_id = ?')
      .all(slotId!) as Array<{ athlete_id: number }>;

    return { slotId: slotId!, athleteIds: allInSlot.map((a) => a.athlete_id) };
  }

  /** Разрешить спортсменов из команды переноса */
  private resolveAthletesFromEntries(
    entries: Array<{ lastName: string; firstName: string }>
  ): { athletes: Athlete[] } | { error: string } {
    const athletes: Athlete[] = [];
    for (const entry of entries) {
      const ref = entry.lastName
        ? `${entry.lastName} ${entry.firstName}`.trim()
        : entry.firstName;
      const resolved = athleteRepo.resolveReference(ref);
      if ('error' in resolved) {
        return { error: resolved.error };
      }
      athletes.push(resolved.athlete);
    }
    return { athletes };
  }

  /** Перенести/изменить тренировку (одного или всего слота) */
  moveTraining(
    athleteEntries: Array<{ lastName: string; firstName: string }>,
    fromDay: number,
    fromTime: string,
    toDay: number,
    toTime: string
  ): ApiResponse {
    const resolved = this.resolveAthletesFromEntries(athleteEntries);
    if ('error' in resolved) return { success: false, message: resolved.error };

    const athleteIds = resolved.athletes.map((a) => a.id);
    const shared = this.findSharedSlot(athleteIds, fromDay, fromTime);
    if (!shared) {
      return { success: false, message: 'Тренировка не найдена или спортсмены в разных слотах.' };
    }

    for (const id of athleteIds) {
      if (!shared.athleteIds.includes(id)) {
        return { success: false, message: 'Тренировка не найдена.' };
      }
    }

    if (athleteEntries.length >= 2) {
      return this.moveEntireSlot(shared.slotId, fromDay, fromTime, toDay, toTime);
    }

    if (shared.athleteIds.length === 2) {
      return this.moveSingleAthlete(athleteIds[0], shared.slotId, fromDay, fromTime, toDay, toTime);
    }

    return this.moveEntireSlot(shared.slotId, fromDay, fromTime, toDay, toTime);
  }

  /** Перенести одного спортсмена из слота */
  private moveSingleAthlete(
    athleteId: number,
    fromSlotId: number,
    fromDay: number,
    fromTime: string,
    toDay: number,
    toTime: string
  ): ApiResponse {
    const toDate = getDateForDayOfWeek(this.currentWeekStart, toDay);
    const isoToDate = toISODate(toDate);
    const endTime = getIndividualEndTime(toTime);
    const db = getDb();

    const slotInfo = db
      .prepare('SELECT is_always, recurring_id, note FROM training_slots WHERE id = ?')
      .get(fromSlotId) as { is_always: number; recurring_id: number | null; note: string };

    const existingTarget = db
      .prepare('SELECT id FROM training_slots WHERE date = ? AND start_time = ?')
      .get(isoToDate, toTime) as { id: number } | undefined;

    if (existingTarget && existingTarget.id !== fromSlotId) {
      const count = (
        db.prepare('SELECT COUNT(*) as c FROM slot_athletes WHERE slot_id = ?').get(existingTarget.id) as {
          c: number;
        }
      ).c;
      if (count >= MAX_ATHLETES_PER_SLOT) {
        return {
          success: false,
          message: 'Время занято, выберите другое свободное время',
        };
      }
      db.prepare('DELETE FROM slot_athletes WHERE slot_id = ? AND athlete_id = ?').run(fromSlotId, athleteId);
      db.prepare('INSERT INTO slot_athletes (slot_id, athlete_id) VALUES (?, ?)').run(existingTarget.id, athleteId);
      this.cleanupEmptySlot(fromSlotId);
    } else if (!existingTarget || existingTarget.id === fromSlotId) {
      const occupied = this.getOccupiedSlots(toDay, isoToDate, fromSlotId);
      if (checkConflict(this.location, toDay, toTime, endTime, occupied, fromSlotId)) {
        return { success: false, message: 'Время занято. Выберите другое свободное время.' };
      }

      db.prepare('DELETE FROM slot_athletes WHERE slot_id = ? AND athlete_id = ?').run(fromSlotId, athleteId);
      this.cleanupEmptySlot(fromSlotId);

      const isAlways = slotInfo.is_always === 1 && slotInfo.recurring_id;
      let recurringId: number | null = null;
      if (isAlways) {
        const recResult = db
          .prepare(
            'INSERT INTO recurring_trainings (location, day_of_week, start_time, end_time) VALUES (?, ?, ?, ?)'
          )
          .run(this.location, toDay, toTime, endTime);
        recurringId = Number(recResult.lastInsertRowid);
        db.prepare('INSERT INTO recurring_training_athletes (recurring_id, athlete_id) VALUES (?, ?)').run(
          recurringId,
          athleteId
        );
        db.prepare('DELETE FROM recurring_training_athletes WHERE recurring_id = ? AND athlete_id = ?').run(
          slotInfo.recurring_id,
          athleteId
        );
      }

      const noteValue = sanitizeStoredNote(slotInfo.note, slotInfo.is_always);
      const newSlot = db
        .prepare(
          'INSERT INTO training_slots (location, date, day_of_week, start_time, end_time, is_always, note, recurring_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .run(
          this.location,
          isoToDate,
          toDay,
          toTime,
          endTime,
          isAlways ? 1 : 0,
          isAlways ? 'ВСЕГДА' : noteValue,
          recurringId
        );
      db.prepare('INSERT INTO slot_athletes (slot_id, athlete_id) VALUES (?, ?)').run(
        Number(newSlot.lastInsertRowid),
        athleteId
      );
    }

    this.logChange('move', `athlete ${athleteId} ${fromDay} ${fromTime} -> ${toDay} ${toTime}`);
    return {
      success: true,
      message: 'Тренировка спортсмена успешно перенесена.',
      schedule: this.buildSchedule(),
    };
  }

  /** Перенести весь слот (двух спортсменов) */
  private moveEntireSlot(
    slotId: number,
    fromDay: number,
    fromTime: string,
    toDay: number,
    toTime: string
  ): ApiResponse {
    const toDate = getDateForDayOfWeek(this.currentWeekStart, toDay);
    const isoToDate = toISODate(toDate);
    const endTime = getIndividualEndTime(toTime);
    const db = getDb();

    const existingTarget = db
      .prepare('SELECT id FROM training_slots WHERE location = ? AND date = ? AND start_time = ?')
      .get(this.location, isoToDate, toTime) as { id: number } | undefined;

    if (existingTarget && existingTarget.id !== slotId) {
      return { success: false, message: 'Время занято. Выберите другое свободное время.' };
    }

    const occupied = this.getOccupiedSlots(toDay, isoToDate, slotId);
    if (checkConflict(this.location, toDay, toTime, endTime, occupied, slotId)) {
      return { success: false, message: 'Время занято. Выберите другое свободное время.' };
    }

    const slotInfo = db
      .prepare('SELECT is_always, recurring_id FROM training_slots WHERE id = ?')
      .get(slotId) as { is_always: number; recurring_id: number | null };

    db.prepare('UPDATE training_slots SET date = ?, day_of_week = ?, start_time = ?, end_time = ? WHERE id = ?').run(
      isoToDate,
      toDay,
      toTime,
      endTime,
      slotId
    );

    if (slotInfo.is_always && slotInfo.recurring_id) {
      db.prepare('UPDATE recurring_trainings SET day_of_week = ?, start_time = ?, end_time = ? WHERE id = ?').run(
        toDay,
        toTime,
        endTime,
        slotInfo.recurring_id
      );
    }

    this.logChange('move', `slot ${slotId} ${fromDay} ${fromTime} -> ${toDay} ${toTime}`);
    return {
      success: true,
      message: 'Тренировка успешно перенесена.',
      schedule: this.buildSchedule(),
    };
  }

  /** Изменить только время (тот же день) */
  changeTime(
    athleteEntries: Array<{ lastName: string; firstName: string }>,
    dayOfWeek: number,
    fromTime: string,
    toTime: string
  ): ApiResponse {
    return this.moveTraining(athleteEntries, dayOfWeek, fromTime, dayOfWeek, toTime);
  }

  /** Переключить признак ВСЕГДА */
  toggleAlways(nameRef: string): ApiResponse {
    const resolved = this.resolveAthlete(nameRef);
    if ('error' in resolved) return { success: false, message: resolved.error };
    const athlete = resolved.athlete;

    const db = getDb();
    const slots = db
      .prepare(
        `SELECT ts.id, ts.is_always, ts.recurring_id, ts.day_of_week, ts.start_time, ts.end_time
         FROM training_slots ts
         JOIN slot_athletes sa ON sa.slot_id = ts.id
         WHERE sa.athlete_id = ?`
      )
      .all(athlete.id) as Array<{
      id: number;
      is_always: number;
      recurring_id: number | null;
      day_of_week: number;
      start_time: string;
      end_time: string;
    }>;

    if (slots.length === 0) {
      return { success: false, message: 'У спортсмена нет тренировок.' };
    }

    const slot = slots[0];
    if (slot.is_always) {
      db.prepare('UPDATE training_slots SET is_always = 0, recurring_id = NULL, note = ? WHERE id = ?').run('', slot.id);
      if (slot.recurring_id) {
        db.prepare('DELETE FROM recurring_training_athletes WHERE recurring_id = ?').run(slot.recurring_id);
        db.prepare('DELETE FROM recurring_trainings WHERE id = ?').run(slot.recurring_id);
      }
      this.logChange('toggle_always', `${nameRef}: ВСЕГДА снят`);
      return { success: true, message: 'Признак ВСЕГДА снят.', schedule: this.buildSchedule() };
    } else {
      const recResult = db
        .prepare(
          'INSERT INTO recurring_trainings (location, day_of_week, start_time, end_time) VALUES (?, ?, ?, ?)'
        )
        .run(this.location, slot.day_of_week, slot.start_time, slot.end_time);
      const recId = Number(recResult.lastInsertRowid);
      db.prepare('INSERT INTO recurring_training_athletes (recurring_id, athlete_id) VALUES (?, ?)').run(
        recId,
        athlete.id
      );
      db.prepare('UPDATE training_slots SET is_always = 1, recurring_id = ? WHERE id = ?').run(recId, slot.id);
      db.prepare('UPDATE training_slots SET note = ? WHERE id = ?').run('ВСЕГДА', slot.id);
      this.logChange('toggle_always', `${nameRef}: ВСЕГДА установлен`);
      return { success: true, message: 'Признак ВСЕГДА установлен.', schedule: this.buildSchedule() };
    }
  }

  /** Изменить фамилию/имя */
  changeName(nameRef: string, newLastName: string, newFirstName: string): ApiResponse {
    const resolved = this.resolveAthlete(nameRef);
    if ('error' in resolved) return { success: false, message: resolved.error };
    const athlete = resolved.athlete;

    const firstName = newFirstName || athlete.firstName;
    athleteRepo.updateName(athlete.id, newLastName, firstName);
    this.logChange('rename', `${formatAthleteName(athlete.lastName, athlete.firstName)} -> ${newLastName} ${firstName}`);
    return {
      success: true,
      message: `Имя спортсмена изменено на ${formatAthleteName(newLastName, firstName)}.`,
      schedule: this.buildSchedule(),
    };
  }

  /** Удалить тренировку */
  deleteTraining(
    nameRef: string,
    dayOfWeek?: number,
    startTime?: string,
    isRecurring?: boolean
  ): ApiResponse {
    const resolved = this.resolveAthlete(nameRef);
    if ('error' in resolved) return { success: false, message: resolved.error };
    const athlete = resolved.athlete;

    const db = getDb();

    if (isRecurring) {
      const recurring = db
        .prepare(
          `SELECT rt.id FROM recurring_trainings rt
           JOIN recurring_training_athletes rta ON rta.recurring_id = rt.id
           WHERE rta.athlete_id = ?`
        )
        .all(athlete.id) as Array<{ id: number }>;

      for (const rec of recurring) {
        db.prepare('DELETE FROM recurring_training_athletes WHERE recurring_id = ?').run(rec.id);
        db.prepare('DELETE FROM recurring_trainings WHERE id = ?').run(rec.id);
        db.prepare('UPDATE training_slots SET is_always = 0, recurring_id = NULL WHERE recurring_id = ?').run(rec.id);
      }
      db.prepare('DELETE FROM slot_athletes WHERE athlete_id = ?').run(athlete.id);
      db.prepare(
        `DELETE FROM training_slots WHERE id NOT IN (SELECT DISTINCT slot_id FROM slot_athletes)`
      ).run();

      this.logChange('delete_recurring', nameRef);
      return {
        success: true,
        message: 'Постоянная тренировка удалена.',
        schedule: this.buildSchedule(),
      };
    }

    if (dayOfWeek !== undefined && startTime) {
      const found = this.findAthleteSlot(nameRef, dayOfWeek, startTime);
      if (!found) return { success: false, message: 'Тренировка не найдена.' };

      const slotInfo = db
        .prepare('SELECT is_always, recurring_id FROM training_slots WHERE id = ?')
        .get(found.slotId) as { is_always: number; recurring_id: number | null };

      db.prepare('DELETE FROM slot_athletes WHERE slot_id = ? AND athlete_id = ?').run(
        found.slotId,
        found.athleteId
      );
      this.cleanupEmptySlot(found.slotId);

      if (slotInfo.is_always && slotInfo.recurring_id) {
        db.prepare('DELETE FROM recurring_training_athletes WHERE recurring_id = ? AND athlete_id = ?').run(
          slotInfo.recurring_id,
          found.athleteId
        );
      }
    } else {
      const slots = db
        .prepare(
          `SELECT ts.id, ts.recurring_id FROM training_slots ts
           JOIN slot_athletes sa ON sa.slot_id = ts.id WHERE sa.athlete_id = ? AND ts.location = ?`
        )
        .all(athlete.id, this.location) as Array<{ id: number; recurring_id: number | null }>;

      for (const s of slots) {
        db.prepare('DELETE FROM slot_athletes WHERE slot_id = ? AND athlete_id = ?').run(s.id, athlete.id);
        if (s.recurring_id) {
          db.prepare('DELETE FROM recurring_training_athletes WHERE recurring_id = ? AND athlete_id = ?').run(
            s.recurring_id,
            athlete.id
          );
        }
        this.cleanupEmptySlot(s.id);
      }
    }

    this.logChange('delete', `${nameRef}${dayOfWeek ? ` ${dayOfWeek} ${startTime}` : ''}`);
    return { success: true, message: 'Тренировка удалена.', schedule: this.buildSchedule() };
  }

  /** Удалить пустой слот */
  private cleanupEmptySlot(slotId: number): void {
    const db = getDb();
    const count = (
      db.prepare('SELECT COUNT(*) as c FROM slot_athletes WHERE slot_id = ?').get(slotId) as { c: number }
    ).c;
    if (count === 0) {
      db.prepare('DELETE FROM training_slots WHERE id = ?').run(slotId);
    }
  }

  /** Получить групповые занятия с учётом переопределений на дату */
  private getGroupEntriesForDate(isoDate: string, dayOfWeek: number): ScheduleEntry[] {
    const db = getDb();
    const entries: ScheduleEntry[] = [];

    for (const fixed of getFixedForDay(this.location, dayOfWeek)) {
      const override = db
        .prepare(
          'SELECT day_of_week, start_time, end_time, is_cancelled FROM group_training_overrides WHERE location = ? AND date = ? AND template_type = ?'
        )
        .get(this.location, isoDate, fixed.type) as
        | { day_of_week: number; start_time: string; end_time: string; is_cancelled: number }
        | undefined;

      if (override?.is_cancelled) continue;

      const entryDay = override?.day_of_week ?? fixed.dayOfWeek;
      if (entryDay !== dayOfWeek) continue;

      const startTime = override?.start_time ?? fixed.startTime;
      const endTime = override?.end_time ?? fixed.endTime;

      entries.push({
        time: `${startTime}–${endTime}`,
        type: fixed.type,
        athletes: '—',
        note: fixed.note,
        startTime,
        endTime,
      });
    }

    // Переопределения, перенесённые на этот день
    const moved = db
      .prepare(
        'SELECT template_type, start_time, end_time FROM group_training_overrides WHERE location = ? AND date = ? AND day_of_week = ? AND is_cancelled = 0'
      )
      .all(this.location, isoDate, dayOfWeek) as Array<{
      template_type: string;
      start_time: string;
      end_time: string;
    }>;

    for (const row of moved) {
      const already = entries.some((e) => e.type === row.template_type);
      if (!already) {
        entries.push({
          time: `${row.start_time}–${row.end_time}`,
          type: row.template_type,
          athletes: '—',
          note: row.template_type === 'Прогон' ? 'Прогон' : 'Групповая',
          startTime: row.start_time,
          endTime: row.end_time,
        });
      }
    }

    return entries;
  }

  /** Сформировать расписание текущей недели */
  buildSchedule(): DaySchedule[] {
    const db = getDb();
    const weekDates = getWeekDates(this.currentWeekStart);
    const schedule: DaySchedule[] = [];

    for (const dayOfWeek of DISPLAY_DAYS) {
      const date = weekDates.get(dayOfWeek)!;
      const isoDate = toISODate(date);
      const entries: ScheduleEntry[] = [];

      if (dayOfWeek !== 7) {
        entries.push(...this.getGroupEntriesForDate(isoDate, dayOfWeek));
      }

      const slots = db
        .prepare(
          'SELECT id, start_time, end_time, is_always, note FROM training_slots WHERE location = ? AND date = ?'
        )
        .all(this.location, isoDate) as Array<{
        id: number;
        start_time: string;
        end_time: string;
        is_always: number;
        note: string;
      }>;

      for (const slot of slots) {
        const athletes = db
          .prepare(
            `SELECT a.last_name, a.first_name FROM athletes a
             JOIN slot_athletes sa ON sa.athlete_id = a.id
             WHERE sa.slot_id = ?`
          )
          .all(slot.id) as Array<{ last_name: string; first_name: string }>;

        if (athletes.length === 0) continue;

        const names = athletes
          .map((a) => formatAthleteName(a.last_name, a.first_name))
          .join(', ');
        entries.push({
          time: `${slot.start_time}–${slot.end_time}`,
          type: getIndividualType(athletes.length),
          athletes: names,
          note: sanitizeStoredNote(slot.note, slot.is_always),
          startTime: slot.start_time,
          endTime: slot.end_time,
        });
      }

      const sorted = sortByTime(entries);
      const isSundayOff = dayOfWeek === 7 && slots.length === 0;

      schedule.push({
        dayName: getDayHeader(dayOfWeek, date),
        date: isoDate,
        dateFormatted: formatDate(date),
        isDayOff: isSundayOff,
        entries: isSundayOff
          ? [{ time: '—', type: 'ВЫХОДНОЙ', athletes: '—', note: '', startTime: '', endTime: '' }]
          : sorted.map(({ time, type, athletes, note }) => ({
              time,
              type,
              athletes,
              note,
              startTime: '',
              endTime: '',
            })),
      });
    }

    return schedule;
  }

  /** Архивировать прошедшие тренировки в историю */
  archivePastTrainings(): void {
    const db = getDb();
    const today = toISODate(new Date());

    // Архив индивидуальных тренировок
    const pastSlots = db
      .prepare('SELECT * FROM training_slots WHERE location = ? AND date < ?')
      .all(this.location, today) as Array<{
      id: number;
      date: string;
      start_time: string;
      end_time: string;
      is_always: number;
      note: string;
    }>;

    for (const slot of pastSlots) {
      const athletes = db
        .prepare(
          `SELECT a.last_name, a.first_name FROM athletes a
           JOIN slot_athletes sa ON sa.athlete_id = a.id WHERE sa.slot_id = ?`
        )
        .all(slot.id) as Array<{ last_name: string; first_name: string }>;

      if (athletes.length > 0) {
        const names = athletes
          .map((a) => formatAthleteName(a.last_name, a.first_name))
          .join(', ');
        const type = getIndividualType(athletes.length);
        const note = getSlotNoteDisplay(slot.note, slot.is_always);

        const exists = db
          .prepare(
            'SELECT 1 FROM history WHERE date = ? AND start_time = ? AND type = ? AND athletes = ?'
          )
          .get(slot.date, slot.start_time, type, names);
        if (!exists) {
          db.prepare(
            'INSERT INTO history (location, date, start_time, end_time, type, athletes, comment) VALUES (?, ?, ?, ?, ?, ?, ?)'
          ).run(this.location, slot.date, slot.start_time, slot.end_time, type, names, note);
        }
      }

      if (!slot.is_always) {
        db.prepare('DELETE FROM slot_athletes WHERE slot_id = ?').run(slot.id);
        db.prepare('DELETE FROM training_slots WHERE id = ?').run(slot.id);
      }
    }

    // Архив групповых тренировок и прогонов за прошедшие дни
    this.archiveFixedTrainingsHistory(today);

    const weekStart = getWeekStart(new Date());
    if (weekStart > this.currentWeekStart) {
      this.currentWeekStart = weekStart;
      this.ensureRecurringForWeek(weekStart);
    }
  }

  /** Сохранить групповые занятия и прогоны в историю */
  private archiveFixedTrainingsHistory(today: string): void {
    const db = getDb();
    const todayDate = new Date(today + 'T00:00:00');

    // Проверяем последние 60 дней на предмет незаархивированных групповых
    for (let i = 1; i <= 60; i++) {
      const d = new Date(todayDate);
      d.setDate(d.getDate() - i);
      const isoDate = toISODate(d);
      const dayOfWeek = d.getDay() === 0 ? 7 : d.getDay();

      if (dayOfWeek === 7) continue; // Воскресенье

      for (const fixed of getFixedForDay(this.location, dayOfWeek)) {
        const exists = db
          .prepare('SELECT 1 FROM history WHERE location = ? AND date = ? AND start_time = ? AND type = ?')
          .get(this.location, isoDate, fixed.startTime, fixed.type);
        if (!exists) {
          db.prepare(
            'INSERT INTO history (location, date, start_time, end_time, type, athletes, comment) VALUES (?, ?, ?, ?, ?, ?, ?)'
          ).run(this.location, isoDate, fixed.startTime, fixed.endTime, fixed.type, '—', fixed.note);
        }
      }
    }
  }

  /** Проверить, что спортсмен указан в строке истории */
  private athleteInHistoryRow(athletesField: string, displayName: string): boolean {
    if (!athletesField || athletesField === '—') return false;
    return athletesField.split(',').some((name) => name.trim() === displayName);
  }

  /** Получить расписание спортсмена за период */
  getAthleteScheduleForPeriod(nameRef: string, from: string, to: string): ApiResponse {
    const resolved = athleteRepo.resolveScheduleReference(nameRef);
    if ('error' in resolved) return { success: false, message: resolved.error };

    const fromDate = parseDate(from);
    const toDate = parseDate(to);
    if (!fromDate || !toDate) {
      return { success: false, message: 'Неверный формат даты в периоде.' };
    }

    this.archivePastTrainings();

    const athlete = resolved.athlete;
    const displayName = formatAthleteName(athlete.lastName, athlete.firstName);
    const fromIso = toISODate(fromDate);
    const toIso = toISODate(toDate);
    const db = getDb();

    const seen = new Set<string>();
    const rawEntries: Array<{ sortKey: string; entry: HistoryEntry }> = [];

    const addEntry = (
      isoDate: string,
      startTime: string,
      endTime: string,
      type: string,
      athletes: string,
      note: string
    ) => {
      const key = `${isoDate}|${startTime}|${type}`;
      if (seen.has(key)) return;
      seen.add(key);
      rawEntries.push({
        sortKey: `${isoDate}T${startTime}`,
        entry: {
          date: formatDate(new Date(isoDate + 'T00:00:00')),
          time: `${startTime}–${endTime}`,
          type,
          athletes,
          note,
        },
      });
    };

    const slotRows = db
      .prepare(
        `SELECT ts.id, ts.date, ts.start_time, ts.end_time, ts.is_always, ts.note
         FROM training_slots ts
         JOIN slot_athletes sa ON sa.slot_id = ts.id
         WHERE sa.athlete_id = ? AND ts.location = ? AND ts.date >= ? AND ts.date <= ?
         ORDER BY ts.date, ts.start_time`
      )
      .all(athlete.id, this.location, fromIso, toIso) as Array<{
      id: number;
      date: string;
      start_time: string;
      end_time: string;
      is_always: number;
      note: string;
    }>;

    for (const slot of slotRows) {
      const athletes = db
        .prepare(
          `SELECT a.last_name, a.first_name FROM athletes a
           JOIN slot_athletes sa ON sa.athlete_id = a.id
           WHERE sa.slot_id = ?`
        )
        .all(slot.id) as Array<{ last_name: string; first_name: string }>;

      const names = athletes.map((a) => formatAthleteName(a.last_name, a.first_name)).join(', ');
      addEntry(
        slot.date,
        slot.start_time,
        slot.end_time,
        getIndividualType(athletes.length),
        names,
        sanitizeStoredNote(slot.note, slot.is_always)
      );
    }

    const historyRows = db
      .prepare(
        'SELECT date, start_time, end_time, type, athletes, comment FROM history WHERE date >= ? AND date <= ? ORDER BY date, start_time'
      )
      .all(fromIso, toIso) as Array<{
      date: string;
      start_time: string;
      end_time: string;
      type: string;
      athletes: string;
      comment: string;
    }>;

    for (const row of historyRows) {
      if (!this.athleteInHistoryRow(row.athletes, displayName)) continue;
      addEntry(row.date, row.start_time, row.end_time, row.type, row.athletes, row.comment);
    }

    rawEntries.sort((a, b) => a.sortKey.localeCompare(b.sortKey));

    return {
      success: true,
      message: `Расписание ${displayName} за период ${from}–${to}.`,
      history: rawEntries.map((r) => r.entry),
    };
  }

  /** Получить историю */
  getHistory(from?: string, to?: string): HistoryEntry[] {
    this.archivePastTrainings();
    const db = getDb();

    let rows: Array<{
      date: string;
      start_time: string;
      end_time: string;
      type: string;
      athletes: string;
      comment: string;
    }>;

    if (from && to) {
      const fromIso = toISODate(parseDate(from)!);
      const toIso = toISODate(parseDate(to)!);
      rows = db
        .prepare(
        'SELECT date, start_time, end_time, type, athletes, comment FROM history WHERE location = ? AND date >= ? AND date <= ? ORDER BY date, start_time'
      )
      .all(this.location, fromIso, toIso) as typeof rows;
    } else {
      rows = db
        .prepare(
        'SELECT date, start_time, end_time, type, athletes, comment FROM history WHERE location = ? ORDER BY date DESC, start_time'
      )
      .all(this.location) as typeof rows;
    }

    return rows.map((r) => ({
      date: formatDate(new Date(r.date + 'T00:00:00')),
      time: `${r.start_time}–${r.end_time}`,
      type: r.type,
      athletes: r.athletes,
      note: r.comment,
    }));
  }

  /** Обработать распознанную команду */
  executeCommand(cmd: ParsedCommand): ApiResponse {
    switch (cmd.action) {
      case 'add': {
        for (let i = 0; i < cmd.athletes.length; i++) {
          const athlete = cmd.athletes[i];
          const result = this.addAthlete(
            athlete.lastName,
            athlete.firstName,
            cmd.dayOfWeek,
            cmd.startTime,
            cmd.note,
            cmd.targetDate
          );
          if (!result.success) return result;
        }
        const names = cmd.athletes.map((a) => formatAthleteName(a.lastName, a.firstName)).join(', ');
        const label = cmd.athletes.length > 1 ? 'Спортсмены' : 'Спортсмен';
        const noteMsg = cmd.note ? ` (${cmd.note})` : '';
        return {
          success: true,
          message: `${label} ${names} добавлен${cmd.athletes.length > 1 ? 'ы' : ''} на ${cmd.startTime}${noteMsg}.`,
          schedule: this.buildSchedule(),
        };
      }
      case 'change_note':
        return this.changeNote(cmd.lastName, cmd.note, cmd.dayOfWeek, cmd.startTime);
      case 'clear_note':
        return this.clearNote(cmd.lastName, cmd.dayOfWeek, cmd.startTime);
      case 'change':
      case 'move':
        return this.moveTraining(cmd.athletes, cmd.fromDay, cmd.fromTime, cmd.toDay, cmd.toTime);
      case 'change_time':
        return this.changeTime(cmd.athletes, cmd.dayOfWeek, cmd.fromTime, cmd.toTime);
      case 'toggle_always':
        return this.toggleAlways(cmd.lastName);
      case 'change_name':
        return this.changeName(cmd.lastName, cmd.newLastName!, cmd.newFirstName!);
      case 'delete':
        return this.deleteTraining(cmd.lastName, cmd.dayOfWeek, cmd.startTime, cmd.isRecurring);
      case 'history_week': {
        const lastWeek = new Date(this.currentWeekStart);
        lastWeek.setDate(lastWeek.getDate() - 7);
        const from = formatDate(lastWeek);
        const toDate = new Date(lastWeek);
        toDate.setDate(toDate.getDate() + 5);
        const to = formatDate(toDate);
        return { success: true, message: 'История за прошлую неделю.', history: this.getHistory(from, to) };
      }
      case 'history_month': {
        const now = new Date();
        const from = formatDate(new Date(now.getFullYear(), now.getMonth() - 1, 1));
        const to = formatDate(new Date(now.getFullYear(), now.getMonth(), 0));
        return { success: true, message: 'История за прошлый месяц.', history: this.getHistory(from, to) };
      }
      case 'history_period':
        return {
          success: true,
          message: `История за период ${cmd.from}–${cmd.to}.`,
          history: this.getHistory(cmd.from, cmd.to),
        };
      case 'athlete_schedule_period':
        return this.getAthleteScheduleForPeriod(cmd.nameRef, cmd.from, cmd.to);
      case 'show_schedule':
        return { success: true, message: 'Текущее расписание.', schedule: this.buildSchedule() };
    }
  }

  /** Перейти на предыдущую неделю */
  prevWeek(): ApiResponse {
    const d = new Date(this.currentWeekStart);
    d.setDate(d.getDate() - 7);
    this.setWeekStart(d);
    return { success: true, message: 'Предыдущая неделя.', schedule: this.buildSchedule() };
  }

  /** Перейти на текущую неделю */
  currentWeek(): ApiResponse {
    this.setWeekStart(new Date());
    return { success: true, message: 'Текущая неделя.', schedule: this.buildSchedule() };
  }

  /** Перейти на следующую неделю */
  nextWeek(): ApiResponse {
    const d = new Date(this.currentWeekStart);
    d.setDate(d.getDate() + 7);
    this.setWeekStart(d);
    return { success: true, message: 'Следующая неделя.', schedule: this.buildSchedule() };
  }

  /** Изменить групповую тренировку на конкретную дату */
  overrideGroupTraining(
    date: string,
    templateType: string,
    dayOfWeek: number,
    startTime: string,
    endTime: string
  ): ApiResponse {
    const db = getDb();
    db.prepare(
      `INSERT INTO group_training_overrides (location, date, template_type, day_of_week, start_time, end_time)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(location, date, template_type) DO UPDATE SET
         day_of_week = excluded.day_of_week,
         start_time = excluded.start_time,
         end_time = excluded.end_time,
         is_cancelled = 0`
    ).run(this.location, date, templateType, dayOfWeek, startTime, endTime);

    this.logChange('group_override', `${templateType} ${date} ${startTime}`);
    return { success: true, message: 'Групповая тренировка изменена.', schedule: this.buildSchedule() };
  }

  /** Экспорт данных расписания за период */
  getExportData(from?: string, to?: string): HistoryEntry[] {
    if (from && to) {
      return this.getHistory(from, to);
    }
    const schedule = this.buildSchedule();
    const result: HistoryEntry[] = [];
    for (const day of schedule) {
      if (day.isDayOff) continue;
      for (const entry of day.entries) {
        result.push({
          date: day.dateFormatted,
          time: entry.time,
          type: entry.type,
          athletes: entry.athletes,
          note: entry.note,
        });
      }
    }
    return result;
  }
}

/** Менеджер сервисов расписания по площадкам */
class ScheduleServiceManager {
  private services = new Map<LocationId, ScheduleService>();

  get(location: LocationId): ScheduleService {
    let svc = this.services.get(location);
    if (!svc) {
      svc = new ScheduleService(location);
      this.services.set(location, svc);
    }
    return svc;
  }
}

export const scheduleManager = new ScheduleServiceManager();
