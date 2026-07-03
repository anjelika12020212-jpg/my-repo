import { DaySchedule, getTypeRowClass } from '../types';

interface Props {
  schedule: DaySchedule[];
}

/** Таблица расписания по дням недели */
export default function ScheduleView({ schedule }: Props) {
  if (schedule.length === 0) {
    return (
      <p className="text-gray-500 text-center py-8">Расписание пусто. Добавьте спортсменов командами.</p>
    );
  }

  return (
    <div className="space-y-4 md:space-y-6">
      {schedule.map((day) => (
        <div key={day.date} className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
          <h3 className="bg-primary-600 text-white px-3 md:px-4 py-2 text-xs md:text-sm font-semibold tracking-wide">
            {day.dayName}
          </h3>
          {day.entries.length === 0 ? (
            <p className="px-4 py-3 text-gray-400 text-sm">Нет занятий</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs md:text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    <th className="px-3 md:px-4 py-2 text-left font-medium text-gray-600">Время</th>
                    <th className="px-3 md:px-4 py-2 text-left font-medium text-gray-600">Тип</th>
                    <th className="px-3 md:px-4 py-2 text-left font-medium text-gray-600">Спортсмен(ы)</th>
                    <th className="px-3 md:px-4 py-2 text-left font-medium text-gray-600">Примечание</th>
                  </tr>
                </thead>
                <tbody>
                  {day.entries.map((entry, i) => (
                    <tr key={i} className={`border-b border-gray-100 ${getTypeRowClass(entry.type)}`}>
                      <td className="px-3 md:px-4 py-2 whitespace-nowrap font-mono">{entry.time}</td>
                      <td className="px-3 md:px-4 py-2 font-medium">{entry.type}</td>
                      <td className="px-3 md:px-4 py-2">{entry.athletes}</td>
                      <td className="px-3 md:px-4 py-2 text-gray-500">{entry.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
