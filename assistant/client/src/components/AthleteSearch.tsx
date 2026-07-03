import { useState, useEffect } from 'react';
import { searchAthletes, fetchAthleteSchedule } from '../services/api';
import { LocationId, HistoryEntry } from '../types';

interface Props {
  location: LocationId;
  onAthleteHistory: (history: HistoryEntry[]) => void;
  onMessage: (text: string, type: 'success' | 'error' | 'info') => void;
}

/** Быстрый поиск спортсмена */
export default function AthleteSearch({ location, onAthleteHistory, onMessage }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Array<{ id: number; name: string }>>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await searchAthletes(query);
        setResults(res.athletes ?? []);
      } catch {
        onMessage('Ошибка поиска спортсмена.', 'error');
      } finally {
        setLoading(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [query, onMessage]);

  const selectAthlete = async (id: number, name: string) => {
    setLoading(true);
    try {
      const res = await fetchAthleteSchedule(id, location);
      if (res.history) {
        onAthleteHistory(res.history);
        onMessage(`Тренировки ${name} за выбранную неделю.`, 'success');
      } else {
        onMessage(res.message, res.success ? 'info' : 'error');
      }
      setQuery(name);
      setResults([]);
    } catch {
      onMessage('Ошибка загрузки расписания спортсмена.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-3 md:p-4 relative">
      <label className="block text-sm font-medium text-gray-700 mb-2">Поиск спортсмена</label>
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Фамилия или имя..."
        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 outline-none"
      />
      {loading && <p className="text-xs text-gray-400 mt-1">Поиск...</p>}
      {results.length > 0 && (
        <ul className="absolute z-10 left-3 right-3 md:left-4 md:right-4 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
          {results.map((a) => (
            <li key={a.id}>
              <button
                type="button"
                onClick={() => selectAthlete(a.id, a.name)}
                className="w-full text-left px-3 py-2 text-sm hover:bg-primary-50"
              >
                {a.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
