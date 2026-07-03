import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import CommandInput from '../components/CommandInput';
import ScheduleView from '../components/ScheduleView';
import HistoryView from '../components/HistoryView';
import MessagePanel from '../components/MessagePanel';
import WeekNavigation from '../components/WeekNavigation';
import AthleteSearch from '../components/AthleteSearch';
import ExportButtons from '../components/ExportButtons';
import { sendCommand, fetchSchedule, undoLastAction } from '../services/api';
import { DaySchedule, HistoryEntry, LocationId, LOCATION_TITLES } from '../types';

interface Props {
  location: LocationId;
}

/** Страница расписания одной площадки */
export default function SchedulePage({ location }: Props) {
  const [command, setCommand] = useState('');
  const [schedule, setSchedule] = useState<DaySchedule[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [messages, setMessages] = useState<Array<{ text: string; type: 'success' | 'error' | 'info' }>>([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'schedule' | 'history'>('schedule');
  const [weekStart, setWeekStart] = useState<string>('');

  const addMessage = useCallback((text: string, type: 'success' | 'error' | 'info') => {
    setMessages((prev) => [{ text, type }, ...prev].slice(0, 10));
  }, []);

  const loadSchedule = useCallback(async () => {
    try {
      const res = await fetchSchedule(location);
      if (res.schedule) setSchedule(res.schedule);
      if (res.weekStart) setWeekStart(res.weekStart);
    } catch {
      addMessage('Ошибка загрузки расписания.', 'error');
    }
  }, [location, addMessage]);

  useEffect(() => {
    loadSchedule();
  }, [loadSchedule]);

  const handleWeekChange = async (week: 'prev' | 'current' | 'next') => {
    setLoading(true);
    try {
      const res = await fetchSchedule(location, week);
      addMessage(res.message, res.success ? 'success' : 'error');
      if (res.schedule) {
        setSchedule(res.schedule);
        setActiveTab('schedule');
      }
      if (res.weekStart) setWeekStart(res.weekStart);
    } catch {
      addMessage('Ошибка переключения недели.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    if (!command.trim()) return;
    setLoading(true);
    try {
      const res = await sendCommand(command, location);
      addMessage(res.message, res.success ? 'success' : 'error');

      if (res.schedule) {
        setSchedule(res.schedule);
        setActiveTab('schedule');
      }
      if (res.history) {
        setHistory(res.history);
        setActiveTab('history');
      }
      if (res.success && !res.schedule && !res.history) {
        await loadSchedule();
      }
      if (res.success) setCommand('');
    } catch {
      addMessage('Ошибка связи с сервером.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleUndo = async () => {
    setLoading(true);
    try {
      const res = await undoLastAction(location);
      addMessage(res.message, res.success ? 'success' : 'info');
      if (res.schedule) setSchedule(res.schedule);
    } catch {
      addMessage('Ошибка отмены действия.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = () => {
    if (!command.trim()) {
      setCommand('Изменить ');
    }
    document.getElementById('command')?.focus();
  };

  const otherLocation: LocationId = location === 'putilkovo' ? 'rokossovskogo' : 'putilkovo';

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-primary-700 text-white shadow-md print:hidden">
        <div className="max-w-6xl mx-auto px-3 md:px-4 py-4 md:py-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h1 className="text-lg md:text-2xl font-bold">{LOCATION_TITLES[location]}</h1>
              <p className="text-primary-100 text-xs md:text-sm mt-1">Нейропомощник тренера</p>
            </div>
            <Link
              to={otherLocation === 'putilkovo' ? '/putilkovo' : '/rokossovskogo'}
              className="text-sm bg-primary-800 hover:bg-primary-900 px-3 py-2 rounded-lg text-center"
            >
              {LOCATION_TITLES[otherLocation]}
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-3 md:px-4 py-4 md:py-6 space-y-4 md:space-y-6">
        <WeekNavigation
          onPrev={() => handleWeekChange('prev')}
          onCurrent={() => handleWeekChange('current')}
          onNext={() => handleWeekChange('next')}
          weekStart={weekStart}
          loading={loading}
        />

        <AthleteSearch
          location={location}
          onAthleteHistory={(h) => {
            setHistory(h);
            setActiveTab('history');
          }}
          onMessage={addMessage}
        />

        <CommandInput
          value={command}
          onChange={setCommand}
          onSubmit={handleSubmit}
          onClear={() => {
            setCommand('');
            setMessages([]);
          }}
          onEdit={handleEdit}
          onUndo={handleUndo}
          loading={loading}
        />

        <MessagePanel messages={messages} />

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 print:hidden">
          <div className="flex gap-2 border-b border-gray-200">
            <button
              onClick={() => setActiveTab('schedule')}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                activeTab === 'schedule'
                  ? 'border-primary-600 text-primary-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              Расписание
            </button>
            <button
              onClick={() => setActiveTab('history')}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                activeTab === 'history'
                  ? 'border-primary-600 text-primary-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              История
            </button>
          </div>
          <ExportButtons location={location} onMessage={addMessage} />
        </div>

        {activeTab === 'schedule' ? (
          <ScheduleView schedule={schedule} />
        ) : (
          <HistoryView history={history} />
        )}
      </main>

      <footer className="text-center text-xs text-gray-400 py-6 print:hidden">
        Нейропомощник тренера &copy; {new Date().getFullYear()}
      </footer>
    </div>
  );
}
