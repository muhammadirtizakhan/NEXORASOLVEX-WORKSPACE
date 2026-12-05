import { Router } from 'express';
import { z } from 'zod';
import { adminOnly, db, person, requireValue, writeAs } from './core.js';

const timeZone = 'Asia/Karachi';
const dateFormat = new Intl.DateTimeFormat('en', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
const isoDay = z.iso.date();
const monthInput = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const dayDate = day => new Date(day + 'T00:00:00.000Z');
const dayString = date => date.toISOString().slice(0, 10);
const formatRecord = ({ day, markedAt }) => ({ day: dayString(day), markedAt });

export function attendanceDay(now = new Date()) {
  const parts = Object.fromEntries(dateFormat.formatToParts(now).map(({ type, value }) => [type, value]));
  return [parts.year.padStart(4, '0'), parts.month, parts.day].join('-');
}

function monthBounds(month) {
  const start = dayDate(month + '-01');
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1);
  return { gte: start, lt: end };
}

function employeeOnly(req, _res, next) {
  requireValue(req.user.role === 'EMPLOYEE', 403, 'Only employees can mark their attendance.');
  next();
}

export const attendanceRoutes = Router();

attendanceRoutes.get('/attendance/me', employeeOnly, async (req, res) => {
  const today = attendanceDay();
  const month = monthInput.optional().parse(req.query.month) ?? today.slice(0, 7);
  requireValue(month <= today.slice(0, 7), 400, 'Choose this month or an earlier month.');
  const account = await db.user.findUniqueOrThrow({
    where: { id: req.user.id },
    select: {
      _count: { select: { attendance: true } },
      attendance: {
        where: { OR: [{ day: monthBounds(month) }, { day: dayDate(today) }] },
        select: { day: true, markedAt: true },
        orderBy: { day: 'asc' },
      },
    },
  });
  const days = account.attendance.map(formatRecord);
  res.json({
    today, month, timeZone,
    joined: attendanceDay(req.user.createdAt),
    todayRecord: days.find(row => row.day === today) ?? null,
    records: days.filter(row => row.day.startsWith(month)),
    total: account._count.attendance,
  });
});

attendanceRoutes.post('/attendance/me', employeeOnly, async (req, res) => {
  const { date } = z.strictObject({ date: isoDay }).parse(req.body);
  const record = await writeAs(req.user, async tx => {
    const markedAt = new Date();
    requireValue(date === attendanceDay(markedAt), 409, 'Attendance can only be marked for today. Refresh to see the current day.');
    const key = { userId: req.user.id, day: dayDate(date) };
    await tx.attendance.createMany({ data: { ...key, markedAt }, skipDuplicates: true });
    return tx.attendance.findUniqueOrThrow({ where: { userId_day: key }, select: { day: true, markedAt: true } });
  });
  res.json(formatRecord(record));
});

attendanceRoutes.get('/attendance/team', adminOnly, async (req, res) => {
  const today = attendanceDay();
  const date = isoDay.optional().parse(req.query.date) ?? today;
  requireValue(date <= today, 400, 'Choose today or an earlier date.');
  const month = date.slice(0, 7);
  const employees = await db.user.findMany({
    where: { OR: [{ role: 'EMPLOYEE', active: true }, { attendance: { some: {} } }] },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    select: {
      ...person, team: true, active: true, createdAt: true, role: true,
      attendance: { where: { day: monthBounds(month) }, select: { day: true, markedAt: true } },
      _count: { select: { attendance: true } },
    },
  });
  const rows = employees.map(employee => ({
    id: employee.id,
    name: employee.name,
    team: employee.team,
    active: employee.active,
    role: employee.role,
    joined: attendanceDay(employee.createdAt),
    markedAt: employee.attendance.find(row => dayString(row.day) === date)?.markedAt ?? null,
    monthTotal: employee.attendance.length,
    total: employee._count.attendance,
  }));
  res.json({ today, date, month, timeZone, rows });
});
