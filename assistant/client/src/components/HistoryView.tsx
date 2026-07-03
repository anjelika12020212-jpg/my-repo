import { HistoryEntry, getTypeRowClass } from '../types';

interface Props {
  history: HistoryEntry[];
}

/** Таблица истории проведённых тренировок */
export default function HistoryView({ history }: Props) {
  if (history.length === 0) {
    return (
      <p className="text-gray-500 text-center py-8">
        История пуста. Используйте команды «Показать прошлую неделю», «Показать период …».
      </p>
    );
  }

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-xs md:text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <th className="px-3 md:px-4 py-2 text-left font-medium text-gray-600">Дата</th>
              <th className="px-3 md:px-4 py-2 text-left font-medium text-gray-600">Время</th>
              <th className="px-3 md:px-4 py-2 text-left font-medium text-gray-600">Тип</th>
              <th className="px-3 md:px-4 py-2 text-left font-medium text-gray-600">Спортсмен(ы)</th>
              <th className="px-3 md:px-4 py-2 text-left font-medium text-gray-600">Примечание</th>
            </tr>
          </thead>
          <tbody>
            {history.map((entry, i) => (
              <tr key={i} className={`border-b border-gray-100 ${getTypeRowClass(entry.type)}`}>
                <td className="px-3 md:px-4 py-2 whitespace-nowrap">{entry.date}</td>
                <td className="px-3 md:px-4 py-2 font-mono whitespace-nowrap">{entry.time}</td>
                <td className="px-3 md:px-4 py-2">{entry.type}</td>
                <td className="px-3 md:px-4 py-2">{entry.athletes}</td>
                <td className="px-3 md:px-4 py-2 text-gray-500">{entry.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
