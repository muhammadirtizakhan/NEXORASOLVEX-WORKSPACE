import { useState } from 'react';
import { CalendarCheck, CalendarDays, Check, ChevronLeft, ChevronRight, Circle, Clock3, Users } from 'lucide-react';
import { useAction, useApi, useResource, useWorkspace } from '../app/api';
import { button, card, Field, Heading, input, LoadError, muted, secondary } from '../app/ui';

const calendarDate = day => new Date(day + 'T00:00:00Z');
const fullDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeZone: 'UTC' });
const monthName = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
const shortDay = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });

function checkInTime(value, timeZone) {
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone }).format(new Date(value));
}

function shiftMonth(month, amount) {
  const date = calendarDate(month + '-01');
  date.setUTCMonth(date.getUTCMonth() + amount);
  return date.toISOString().slice(0, 7);
}

function Stat({ icon: Icon, label, value }) {
  return <div className={card + ' flex items-center gap-3'}>
    <span className="feature-icon" aria-hidden="true"><Icon size={19} /></span>
    <div><p className={muted}>{label}</p><p className="text-2xl font-semibold leading-tight tabular-nums">{value}</p></div>
  </div>;
}

function MonthCalendar({ data, setMonth, todayRecord, mark, busy }) {
  const start = calendarDate(data.month + '-01');
  const end = calendarDate(shiftMonth(data.month, 1) + '-01');
  const leading = (start.getUTCDay() + 6) % 7;
  const length = Math.round((end - start) / 86_400_000);
  const marks = new Map(data.records.map(record => [record.day, record.markedAt]));
  if (todayRecord) marks.set(todayRecord.day, todayRecord.markedAt);
  return <section className={card + ' space-y-4'}>
    <div className="flex gap-3 flex-wrap justify-between items-center">
      <h2 className="text-lg font-semibold">{monthName.format(start)}</h2>
      <div className="flex gap-2">
        <button className={secondary} aria-label="Previous month" onClick={() => setMonth(shiftMonth(data.month, -1))}><ChevronLeft size={16} /></button>
        <button className={secondary} aria-label="Next month" disabled={data.month >= data.today.slice(0, 7)}
          onClick={() => setMonth(shiftMonth(data.month, 1))}><ChevronRight size={16} /></button>
      </div>
    </div>
    <div className="attendance-calendar">
      {Array.from({ length: 7 }, (_, index) => {
        const label = shortDay.format(new Date(Date.UTC(2024, 0, 1 + index)));
        return <span className="attendance-weekday" key={label}>{label}</span>;
      })}
      {Array.from({ length: leading }, (_, index) => <span key={'blank-' + index} aria-hidden="true" />)}
      {Array.from({ length }, (_, index) => {
        const day = data.month + '-' + String(index + 1).padStart(2, '0');
        const markedAt = marks.get(day);
        if (day === data.today && !markedAt) {
          return <button type="button" key={day} className="attendance-day attendance-day-action" data-today="true"
            aria-label="Mark today present" title="Mark today present" disabled={busy} onClick={mark}>
            <span aria-hidden="true">{index + 1}</span><Circle size={13} aria-hidden="true" />
          </button>;
        }
        const available = day <= data.today && day >= data.joined;
        const status = markedAt ? 'Present' : available ? 'Not marked' : day < data.joined ? 'Before joining' : 'Upcoming';
        return <div key={day} className="attendance-day" data-present={Boolean(markedAt)} data-today={day === data.today}>
          <span className="sr-only">{fullDate.format(calendarDate(day))} · {status}{markedAt && ' · ' + checkInTime(markedAt, data.timeZone)}</span>
          <span aria-hidden="true">{index + 1}</span>
          {markedAt && <Check size={15} aria-hidden="true" />}
        </div>;
      })}
    </div>
    <div className={muted + ' flex flex-wrap gap-x-5 gap-y-2'}>
      <span className="inline-flex gap-2 items-center"><Check size={15} className="attendance-check" aria-hidden="true" /> Present</span>
      <span className="inline-flex gap-2 items-center"><Circle size={13} className="text-[var(--accent-ink)]" aria-hidden="true" /> Today</span>
    </div>
  </section>;
}

function EmployeeAttendance() {
  const [month, setMonth] = useState('');
  const resource = useResource('/attendance/me' + (month ? '?month=' + month : ''), { pollMs: 30_000 });
  const api = useApi();
  const { busy, run } = useAction();
  const [saved, setSaved] = useState(null);
  if (resource.error) return <LoadError error={resource.error} retry={resource.refresh} />;
  if (!resource.data) return <p role="status" className={muted}>Loading attendance…</p>;
  const data = resource.data;
  const todayRecord = data.todayRecord ?? (saved?.day === data.today ? saved : null);

  function mark() {
    void run(async () => {
      try {
        setSaved(await api('/attendance/me', { method: 'POST', body: { date: data.today } }));
      } finally {
        resource.refresh();
      }
    }, 'Attendance marked');
  }

  return <>
    <div className={card + ' attendance-today'}>
      <div className="flex gap-4 items-center min-w-0">
        <span className="attendance-today-icon"><CalendarCheck size={26} aria-hidden="true" /></span>
        <div>
          <h2 className="text-lg font-semibold">Today's check-in</h2>
          <p className={muted}>{fullDate.format(calendarDate(data.today))} · Pakistan time</p>
        </div>
      </div>
      {todayRecord ? <p className="attendance-present" role="status"><Check size={17} aria-hidden="true" /> Present · {checkInTime(todayRecord.markedAt, data.timeZone)}</p>
        : <button className={button} type="button" disabled={busy} onClick={mark}><Circle size={15} aria-hidden="true" /> {busy ? 'Marking…' : 'Mark present'}</button>}
    </div>
    <div className="attendance-stats">
      <Stat icon={CalendarDays} label={'Present in ' + monthName.format(calendarDate(data.month + '-01'))} value={data.records.length} />
      <Stat icon={CalendarCheck} label="Total present days" value={data.total} />
    </div>
    <MonthCalendar data={data} setMonth={setMonth} todayRecord={todayRecord} mark={mark} busy={busy} />
  </>;
}

function TeamAttendance() {
  const [date, setDate] = useState('');
  const resource = useResource('/attendance/team' + (date ? '?date=' + date : ''), { pollMs: 30_000 });
  if (resource.error) return <div className="space-y-3">
    <LoadError error={resource.error} retry={resource.refresh} />
    {date && <button className={secondary} onClick={() => setDate('')}>Back to today</button>}
  </div>;
  if (!resource.data) return <p role="status" className={muted}>Loading attendance…</p>;
  const data = resource.data;
  const rows = data.rows.filter(row => row.joined <= data.date);
  const present = rows.filter(row => row.markedAt).length;
  const unmarked = rows.filter(row => !row.markedAt && (data.date !== data.today || (row.active && row.role === 'EMPLOYEE'))).length;
  return <>
    <div className={card + ' attendance-today'}>
      <div className="flex gap-4 items-center">
        <span className="attendance-today-icon"><CalendarDays size={26} aria-hidden="true" /></span>
        <div><h2 className="text-lg font-semibold">Daily attendance sheet</h2>
          <p className={muted}>{fullDate.format(calendarDate(data.date))} · Pakistan time</p></div>
      </div>
      <div className="flex gap-2 items-end flex-wrap">
        <Field label="Attendance date"><input className={input} type="date" max={data.today} value={data.date}
          onChange={event => { if (event.target.value && event.target.value <= data.today) setDate(event.target.value); }} /></Field>
        {data.date !== data.today && <button className={secondary + ' min-h-10'} onClick={() => setDate('')}>Today</button>}
      </div>
    </div>
    <div className="attendance-stats">
      <Stat icon={Users} label="Employees in this sheet" value={rows.length} />
      <Stat icon={CalendarCheck} label="Present on selected date" value={present} />
      <Stat icon={Clock3} label="Not marked" value={unmarked} />
    </div>
    <div className="surface table-scroll min-w-0" role="region" aria-label="Employee attendance" tabIndex={0}>
      <table className="workspace-table attendance-table">
        <caption className="sr-only">Employee attendance</caption>
        <thead><tr><th scope="col">Employee</th><th scope="col">Daily status</th><th scope="col">Check-in time</th>
          <th scope="col">Days in {monthName.format(calendarDate(data.month + '-01'))}</th><th scope="col">Total days</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.id}>
          <th scope="row" className="wrap-anywhere">
            <span className="block font-medium">{row.name}</span>
            <span className={muted + ' font-normal'}>{[row.team, !row.active ? 'Inactive' : row.role === 'ADMIN' ? 'Now an admin' : ''].filter(Boolean).join(' · ')}</span>
          </th>
          <td>{row.markedAt ? <span className="attendance-present"><Check size={14} aria-hidden="true" /> Present</span>
            : <span className={muted}>{data.date === data.today && (!row.active || row.role !== 'EMPLOYEE') ? '—' : 'Not marked'}</span>}</td>
          <td className="whitespace-nowrap">{row.markedAt ? <time dateTime={row.markedAt}>{checkInTime(row.markedAt, data.timeZone)}</time> : '—'}</td>
          <td className="tabular-nums">{row.monthTotal}</td>
          <td className="tabular-nums">{row.total}</td>
        </tr>)}
        {!rows.length && <tr><td colSpan={5} className={muted}>No employees for this date.</td></tr>}</tbody>
      </table>
    </div>
  </>;
}

export default function Attendance() {
  const { admin } = useWorkspace();
  return <section className="min-w-0 space-y-5">
    <Heading>Attendance</Heading>
    {admin ? <TeamAttendance /> : <EmployeeAttendance />}
  </section>;
}
