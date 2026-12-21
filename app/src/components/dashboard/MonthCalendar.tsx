import { addDays, endOfMonth, format, startOfMonth, startOfWeek } from "date-fns";

export default function MonthCalendar({ eventDays }: { eventDays: string[] }) {
  const today = new Date();
  const first = startOfMonth(today);
  const start = startOfWeek(first, { weekStartsOn: 0 });
  const last = endOfMonth(today);
  const days: Date[] = [];
  for (let d = start; d <= last || d.getDay() !== 0; d = addDays(d, 1)) days.push(d);
  const marked = new Set(eventDays);

  return (
    <div className="card">
      <h2 className="text-center text-sm font-semibold mb-2">{format(today, "MMMM yyyy")}</h2>
      <div className="grid grid-cols-7 text-center text-[11px] gap-y-1">
        {["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].map((n) => (
          <span key={n} className="font-semibold text-gray-500 py-1">{n}</span>
        ))}
        {days.map((d) => {
          const inMonth = d.getMonth() === today.getMonth();
          const isToday = format(d, "yyyy-MM-dd") === format(today, "yyyy-MM-dd");
          return (
            <span
              key={d.toISOString()}
              className={`py-1.5 relative ${inMonth ? "" : "text-gray-300"} ${isToday ? "bg-blue-600 text-white rounded" : ""} ${d.getDay() === 0 && inMonth && !isToday ? "text-red-500" : ""}`}
            >
              {d.getDate()}
              {marked.has(format(d, "yyyy-MM-dd")) && <i className="absolute bottom-0.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-lamaPurple" />}
            </span>
          );
        })}
      </div>
    </div>
  );
}
