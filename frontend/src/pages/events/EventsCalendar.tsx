import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { ChevronLeft, ChevronRight, Plus, X, MapPin, CalendarDays, UserRound, Clock } from "lucide-react"
import { listEvents, type EventRecord } from "../../services/eventApi"
import { getIndianNationalHolidays } from "../../data/nationalHolidays"

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const eventColors: Record<string, string> = { Fundraiser: "#1AACB8", Training: "#6366F1", Outreach: "#10B981", Meeting: "#94A3B8", Community: "#8B5CF6" }

export default function EventsCalendar() {
  const today = new Date()
  const [month, setMonth] = useState(today.getMonth())
  const [year, setYear] = useState(today.getFullYear())
  const [events, setEvents] = useState<EventRecord[]>([])
  const [error, setError] = useState("")
  const [selectedEvent, setSelectedEvent] = useState<EventRecord | null>(null)
  const navigate = useNavigate()

  useEffect(() => {
    let active = true
    // Use local month boundaries converted to ISO to avoid missing events near timezone edges.
    const from = new Date(year, month, 1).toISOString()
    const to = new Date(year, month + 1, 1).toISOString()
    listEvents({ from, to, limit: 200 })
      .then((result) => { if (active) { setEvents(result.items); setError("") } })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Unable to load events.") })
    return () => { active = false }
  }, [month, year])

  const firstDay = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const eventsByDay = new Map<number, EventRecord[]>()
  const holidaysByDay = new Map<number, string[]>()
  for (const holiday of getIndianNationalHolidays(year)) {
    const [holidayYear, holidayMonth, holidayDay] = holiday.date.split("-").map(Number)
    if (holidayYear === year && holidayMonth === month + 1) holidaysByDay.set(holidayDay, [...(holidaysByDay.get(holidayDay) ?? []), holiday.name])
  }
  for (const event of events) {
    const date = new Date(event.startsAt)
    if (Number.isNaN(date.getTime()) || date.getMonth() !== month || date.getFullYear() !== year) continue
    eventsByDay.set(date.getDate(), [...(eventsByDay.get(date.getDate()) ?? []), event])
  }

  const prev = () => { if (month === 0) { setMonth(11); setYear((y) => y - 1) } else setMonth((m) => m - 1) }
  const next = () => { if (month === 11) { setMonth(0); setYear((y) => y + 1) } else setMonth((m) => m + 1) }
  const cells: Array<number | null> = []
  for (let i = 0; i < firstDay; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(d)

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <div><h1 className="page-title">Events Calendar</h1><p className="page-subtitle">View events and India’s national holidays on the calendar</p></div>
        <button className="btn-primary" onClick={() => navigate("/events")}><Plus size={16} /> Add Event</button>
      </div>
      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      <div className="flex gap-4 flex-wrap">
        <div className="flex items-center gap-1.5 text-xs text-slate-500"><span className="w-3 h-3 rounded-sm bg-rose-100 ring-1 ring-rose-300" />National holiday</div>
        {Object.entries(eventColors).map(([label, color]) => <div key={label} className="flex items-center gap-1.5 text-xs text-slate-500"><span className="w-3 h-3 rounded-full" style={{ background: color }} />{label}</div>)}
      </div>
      <div className="card">
        <div className="card-header"><button onClick={prev} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500" aria-label="Previous month"><ChevronLeft size={18} /></button><h2 className="card-title">{MONTHS[month]} {year}</h2><button onClick={next} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500" aria-label="Next month"><ChevronRight size={18} /></button></div>
        <div className="card-body">
          <div className="grid grid-cols-7 mb-2">{DAYS.map((d) => <div key={d} className="text-center text-[11px] font-bold text-slate-400 uppercase py-1">{d}</div>)}</div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((day, i) => {
              if (!day) return <div key={`empty-${i}`} />
              const dayEvents = eventsByDay.get(day) ?? []
              const dayHolidays = holidaysByDay.get(day) ?? []
              const isToday = day === today.getDate() && month === today.getMonth() && year === today.getFullYear()
              return <div key={day} className={`min-h-[90px] p-1.5 rounded-lg border ${isToday ? "border-teal-400 bg-teal-50" : "border-slate-100 bg-white"}`}>
                <div className={`text-xs font-bold w-6 h-6 flex items-center justify-center rounded-full mb-1 ${isToday ? "text-white" : "text-slate-700"}`} style={isToday ? { background: "#1AACB8" } : {}}>{day}</div>
                <div className="flex flex-col gap-0.5">
                  {dayHolidays.map((holiday) => <div key={holiday} className="border-l-2 border-rose-500 bg-rose-50 px-1 py-0.5 text-[10px] font-bold text-rose-800 truncate" title={`National holiday: ${holiday}`}>{holiday}</div>)}
                  {dayEvents.map((ev) => <button type="button" key={ev.id} onClick={() => setSelectedEvent(ev)} className="w-full text-left border-l-2 text-[10px] font-semibold px-1 py-1 truncate rounded-sm hover:brightness-95 focus:outline-none focus:ring-2 focus:ring-teal-500" title={`View ${ev.title}`} style={{ borderColor: ev.status === "Cancelled" ? "#94A3B8" : (eventColors[ev.eventType] ?? "#64748B"), background: ev.status === "Cancelled" ? "#F1F5F9" : `${eventColors[ev.eventType] ?? "#64748B"}18`, color: ev.status === "Cancelled" ? "#64748B" : (eventColors[ev.eventType] ?? "#475569"), textDecoration: ev.status === "Cancelled" ? "line-through" : undefined }}><span className="font-bold">{ev.eventType} · </span>{ev.title}</button>)}
                </div>
              </div>
            })}
          </div>
        </div>
      </div>

      {selectedEvent && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) setSelectedEvent(null) }}>
        <section role="dialog" aria-modal="true" aria-labelledby="calendar-event-title" className="w-full max-w-lg rounded-2xl bg-white shadow-2xl p-6">
          <div className="flex items-start justify-between gap-3 mb-5"><div><span className="badge badge-teal">{selectedEvent.eventType}</span><h2 id="calendar-event-title" className="text-xl font-bold text-slate-800 mt-2">{selectedEvent.title}</h2><span className={`inline-block mt-2 ${selectedEvent.status === "Completed" ? "badge badge-green" : selectedEvent.status === "Cancelled" ? "badge badge-red" : "badge badge-yellow"}`}>{selectedEvent.status}</span></div><button type="button" className="btn-close-danger" aria-label="Close event preview" onClick={() => setSelectedEvent(null)}><X size={17} /></button></div>
          <div className="space-y-3 text-sm text-slate-600">
            <p className="flex items-center gap-2"><CalendarDays size={16} />{new Date(selectedEvent.startsAt).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
            <p className="flex items-center gap-2"><Clock size={16} />{new Date(selectedEvent.startsAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</p>
            <p className="flex items-center gap-2"><MapPin size={16} />{selectedEvent.location || "Venue not specified"}</p>
            <p className="flex items-center gap-2"><UserRound size={16} />{selectedEvent.organizer || "Organizer not specified"}</p>
            {selectedEvent.description && <p className="border-t pt-3">{selectedEvent.description}</p>}
          </div>
          <div className="flex justify-end gap-2 mt-6"><button type="button" className="btn-secondary" onClick={() => setSelectedEvent(null)}>Close</button><button type="button" className="btn-primary" onClick={() => { setSelectedEvent(null); navigate("/events") }}>Open Event Management</button></div>
        </section>
      </div>}
    </div>
  )
}
