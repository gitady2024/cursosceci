import type { TeacherScheduleSlot } from '@/types/database';

const DAY_MAP: Array<[string, string]> = [
  ['lunes', 'Lunes'],
  ['martes', 'Martes'],
  ['miercoles', 'Miércoles'],
  ['jueves', 'Jueves'],
  ['viernes', 'Viernes'],
  ['sabado', 'Sábado'],
];

function norm(v: string): string {
  return v
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function normalizeDay(raw: string): string | null {
  const n = norm(raw);
  if (!n) return null;
  for (const [key, canonical] of DAY_MAP) {
    if (n.includes(key)) return canonical;
  }
  return null;
}

function normalizeSchedule(raw: string): string | null {
  const n = norm(raw);
  if (!n) return null;
  if (n.includes('10') || n.includes('manana')) return '10:00 a 12:00 hs.';
  if (n.includes('14') || n.includes('tarde')) return '14:00 a 16:00 hs.';
  if (n.includes('18') || n.includes('noche')) return '18:00 a 20:00 hs.';
  return null;
}

/**
 * Parses teacher day/schedule columns from Excel into canonical TeacherScheduleSlot[].
 * Supports single values ("Lunes", "10:00 a 12:00 hs.") as well as multiple
 * values separated by ";", "|", "/" or ",".
 */
export function parseTeacherScheduleSlots(
  dayInput?: string | null,
  scheduleInput?: string | null
): TeacherScheduleSlot[] {
  const rawDay = (dayInput ?? '').trim();
  const rawSched = (scheduleInput ?? '').trim();

  if (!rawDay && !rawSched) return [];

  const splitParts = (val: string) =>
    val
      .split(/[;|/,]+/)
      .map((s) => s.trim())
      .filter(Boolean);

  const dayParts = splitParts(rawDay);
  const schedParts = splitParts(rawSched);

  const days = dayParts.map(normalizeDay).filter((d): d is string => Boolean(d));
  const scheds = schedParts
    .map(normalizeSchedule)
    .filter((s): s is string => Boolean(s));

  const rawSlots: TeacherScheduleSlot[] = [];

  if (days.length > 0 && scheds.length > 0) {
    if (days.length === scheds.length) {
      for (let i = 0; i < days.length; i++) {
        rawSlots.push({ day: days[i], schedule: scheds[i] });
      }
    } else if (scheds.length === 1) {
      for (const d of days) {
        rawSlots.push({ day: d, schedule: scheds[0] });
      }
    } else if (days.length === 1) {
      for (const s of scheds) {
        rawSlots.push({ day: days[0], schedule: s });
      }
    } else {
      for (const d of days) {
        for (const s of scheds) {
          rawSlots.push({ day: d, schedule: s });
        }
      }
    }
  } else if (days.length === 0 && schedParts.length > 0) {
    // Support combined entries in the schedule column like "Lunes 10:00 a 12:00 hs."
    for (const part of schedParts) {
      const d = normalizeDay(part);
      const s = normalizeSchedule(part);
      if (d && s) rawSlots.push({ day: d, schedule: s });
    }
  }

  const seen = new Set<string>();
  return rawSlots.filter((slot) => {
    const key = `${slot.day}|${slot.schedule}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
