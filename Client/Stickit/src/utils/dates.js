export function getStartOfTodayMs() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function classifyDueDate(dueDate, startOfTodayMs) {
  if (!dueDate) return 'none';
  const dueMs = new Date(dueDate).setHours(0, 0, 0, 0);
  if (Number.isNaN(dueMs)) return 'none';
  const oneDay = 24 * 60 * 60 * 1000;
  if (dueMs < startOfTodayMs) return 'overdue';
  if (dueMs === startOfTodayMs) return 'today';
  if (dueMs <= startOfTodayMs + 7 * oneDay) return 'week';
  return 'upcoming';
}

export function formatShortDate(isoDate) {
  if (!isoDate) return '';
  return new Date(isoDate).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function toDateKey(dateValue) {
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
