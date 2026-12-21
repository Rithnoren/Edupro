"use client";

import { useMemo, useState } from "react";
import { Calendar, dateFnsLocalizer, Views, type View } from "react-big-calendar";
import { format, getDay, parse, startOfWeek } from "date-fns";
import { enUS } from "date-fns/locale";
import "react-big-calendar/lib/css/react-big-calendar.css";

const localizer = dateFnsLocalizer({ format, parse, startOfWeek: () => startOfWeek(new Date(), { weekStartsOn: 1 }), getDay, locales: { "en-US": enUS } });
const DAY_INDEX: Record<string, number> = { MONDAY: 0, TUESDAY: 1, WEDNESDAY: 2, THURSDAY: 3, FRIDAY: 4 };

export type ScheduleLesson = { id: string; title: string; day: string; start: string; end: string };

export default function ScheduleCalendar({ lessons }: { lessons: ScheduleLesson[] }) {
  const [view, setView] = useState<View>(Views.WORK_WEEK);
  const [date, setDate] = useState(() => new Date());

  const events = useMemo(() => {
    const monday = startOfWeek(date, { weekStartsOn: 1 });
    return lessons.map((l) => {
      const base = new Date(monday);
      base.setDate(monday.getDate() + DAY_INDEX[l.day]);
      const [sh, sm] = l.start.split(":").map(Number);
      const [eh, em] = l.end.split(":").map(Number);
      const s = new Date(base); s.setHours(sh, sm, 0, 0);
      const e = new Date(base); e.setHours(eh, em, 0, 0);
      return { id: l.id, title: l.title, start: s, end: e };
    });
  }, [lessons, date]);

  return (
    <div className="h-[560px]">
      <Calendar
        localizer={localizer}
        events={events}
        view={view}
        onView={setView}
        date={date}
        onNavigate={setDate}
        views={[Views.WORK_WEEK, Views.DAY]}
        min={new Date(1970, 0, 1, 8, 0)}
        max={new Date(1970, 0, 1, 17, 0)}
        startAccessor="start"
        endAccessor="end"
        eventPropGetter={() => ({ style: { backgroundColor: "var(--schedule-event, #CFCEFF)", color: "#1f2937", border: "none" } })}
      />
    </div>
  );
}
