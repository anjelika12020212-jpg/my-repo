import { Router, Request, Response } from 'express';
import { scheduleManager } from '../services/scheduleService.js';
import { parseCommand } from '../utils/commandParser.js';
import { isValidLocation, LocationId } from '../config/constants.js';
import { athleteRepo, formatAthleteName } from '../services/athleteService.js';
import { restoreLatestBackup } from '../services/backupService.js';
import { getWeekStart, formatDate } from '../utils/dateUtils.js';

const router = Router();

function getLocation(req: Request): LocationId | null {
  const loc = (req.query.location as string) || (req.body?.location as string) || 'putilkovo';
  return isValidLocation(loc) ? loc : null;
}

/** POST /api/request — обработка команд на естественном языке */
router.post('/request', (req: Request, res: Response) => {
  const location = getLocation(req);
  if (!location) {
    res.status(400).json({ success: false, message: 'Неверная площадка.' });
    return;
  }

  const { text } = req.body;
  if (!text || typeof text !== 'string') {
    res.status(400).json({ success: false, message: 'Не указан текст команды.' });
    return;
  }

  const parsed = parseCommand(text);
  if ('error' in parsed) {
    res.json({ success: false, message: parsed.error });
    return;
  }

  const svc = scheduleManager.get(location);
  const result = svc.executeCommand(parsed);
  res.json(result);
});

/** GET /api/schedule — получить расписание недели */
router.get('/schedule', (req: Request, res: Response) => {
  const location = getLocation(req);
  if (!location) {
    res.status(400).json({ success: false, message: 'Неверная площадка.' });
    return;
  }

  const svc = scheduleManager.get(location);
  svc.archivePastTrainings();

  const week = req.query.week as string | undefined;
  if (week === 'prev') {
    res.json(svc.prevWeek());
    return;
  }
  if (week === 'next') {
    res.json(svc.nextWeek());
    return;
  }
  if (week === 'current') {
    res.json(svc.currentWeek());
    return;
  }

  res.json({
    success: true,
    message: 'Расписание загружено.',
    schedule: svc.buildSchedule(),
    weekStart: formatDate(svc.getCurrentWeekStart()),
  });
});

/** GET /api/history — получить историю тренировок */
router.get('/history', (req: Request, res: Response) => {
  const location = getLocation(req);
  if (!location) {
    res.status(400).json({ success: false, message: 'Неверная площадка.' });
    return;
  }

  const { from, to } = req.query;
  const svc = scheduleManager.get(location);
  const history = svc.getHistory(from as string | undefined, to as string | undefined);
  res.json({ success: true, message: 'История загружена.', history });
});

/** GET /api/athletes/search — поиск спортсменов */
router.get('/athletes/search', (req: Request, res: Response) => {
  const q = (req.query.q as string) || '';
  if (!q.trim()) {
    res.json({ success: true, athletes: [] });
    return;
  }
  const athletes = athleteRepo.search(q).map((a) => ({
    id: a.id,
    name: formatAthleteName(a.lastName, a.firstName),
  }));
  res.json({ success: true, athletes });
});

/** GET /api/athletes/:id/schedule — расписание спортсмена за неделю */
router.get('/athletes/:id/schedule', (req: Request, res: Response) => {
  const location = getLocation(req);
  if (!location) {
    res.status(400).json({ success: false, message: 'Неверная площадка.' });
    return;
  }

  const athlete = athleteRepo.findById(Number(req.params.id));
  if (!athlete) {
    res.json({ success: false, message: 'Спортсмен не найден.' });
    return;
  }

  const svc = scheduleManager.get(location);
  const weekStart = svc.getCurrentWeekStart();
  const from = formatDate(weekStart);
  const toDate = new Date(weekStart);
  toDate.setDate(toDate.getDate() + 6);
  const to = formatDate(toDate);

  const nameRef = formatAthleteName(athlete.lastName, athlete.firstName);
  const result = svc.getAthleteScheduleForPeriod(nameRef, from, to);
  res.json(result);
});

/** PUT /api/training — обновить тренировку */
router.put('/training', (req: Request, res: Response) => {
  const location = getLocation(req);
  if (!location) {
    res.status(400).json({ success: false, message: 'Неверная площадка.' });
    return;
  }

  const svc = scheduleManager.get(location);
  const { action, lastName, fromDay, fromTime, toDay, toTime, dayOfWeek, newLastName, newFirstName } =
    req.body;

  let result;
  switch (action) {
    case 'move':
      result = svc.moveTraining(
        [{ lastName, firstName: '' }],
        fromDay,
        fromTime,
        toDay,
        toTime
      );
      break;
    case 'change_time':
      result = svc.changeTime([{ lastName, firstName: '' }], dayOfWeek, fromTime, toTime);
      break;
    case 'toggle_always':
      result = svc.toggleAlways(lastName);
      break;
    case 'change_name':
      result = svc.changeName(lastName, newLastName, newFirstName);
      break;
    case 'change_note':
      result = svc.changeNote(lastName, req.body.note, dayOfWeek, req.body.startTime);
      break;
    case 'clear_note':
      result = svc.clearNote(lastName, dayOfWeek, req.body.startTime);
      break;
    case 'group_override':
      result = svc.overrideGroupTraining(
        req.body.date,
        req.body.templateType,
        req.body.dayOfWeek,
        req.body.startTime,
        req.body.endTime
      );
      break;
    default:
      res.status(400).json({ success: false, message: 'Неизвестное действие.' });
      return;
  }
  res.json(result);
});

/** DELETE /api/training — удалить тренировку */
router.delete('/training', (req: Request, res: Response) => {
  const location = getLocation(req);
  if (!location) {
    res.status(400).json({ success: false, message: 'Неверная площадка.' });
    return;
  }

  const svc = scheduleManager.get(location);
  const { lastName, dayOfWeek, startTime, isRecurring } = req.body;
  const result = svc.deleteTraining(lastName, dayOfWeek, startTime, isRecurring);
  res.json(result);
});

/** POST /api/undo — отменить последнее действие */
router.post('/undo', (req: Request, res: Response) => {
  const location = getLocation(req);
  if (!location) {
    res.status(400).json({ success: false, message: 'Неверная площадка.' });
    return;
  }

  res.json({
    success: false,
    message: 'Отмена последнего действия пока не реализована для этой операции.',
    schedule: scheduleManager.get(location).buildSchedule(),
  });
});

/** POST /api/restore — восстановить БД из резервной копии */
router.post('/restore', (_req: Request, res: Response) => {
  const result = restoreLatestBackup();
  res.json(result);
});

/** GET /api/export — данные для экспорта */
router.get('/export', (req: Request, res: Response) => {
  const location = getLocation(req);
  if (!location) {
    res.status(400).json({ success: false, message: 'Неверная площадка.' });
    return;
  }

  const { from, to, format } = req.query;
  const svc = scheduleManager.get(location);
  const data = svc.getExportData(from as string | undefined, to as string | undefined);

  if (format === 'json') {
    res.json({ success: true, data, weekStart: formatDate(getWeekStart()) });
    return;
  }

  res.json({ success: true, data });
});

export default router;
