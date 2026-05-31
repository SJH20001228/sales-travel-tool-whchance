export function toMonthKey(dateInput: string | Date): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}${month}`;
}

export function currentMonthKey(): string {
  return toMonthKey(new Date());
}

export function monthKeyToLabel(month: string): string {
  return `${month.slice(0, 4)}.${month.slice(4, 6)}`;
}

export function addMonths(month: string, offset: number): string {
  const year = Number(month.slice(0, 4));
  const monthIndex = Number(month.slice(4, 6)) - 1;
  const date = new Date(year, monthIndex + offset, 1);
  return toMonthKey(date);
}

export function toInputDateTime(dateInput: string | Date = new Date()): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatDateTime(dateInput: string): string {
  const date = new Date(dateInput);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatDayKey(dateInput: string | Date): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function getMonthDays(month: string) {
  const year = Number(month.slice(0, 4));
  const monthIndex = Number(month.slice(4, 6)) - 1;
  const first = new Date(year, monthIndex, 1);
  const startOffset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells: Array<{ date: Date; inMonth: boolean; dayKey: string }> = [];

  for (let i = 0; i < 42; i += 1) {
    const date = new Date(year, monthIndex, i - startOffset + 1);
    cells.push({
      date,
      inMonth: date.getMonth() === monthIndex,
      dayKey: formatDayKey(date),
    });
  }

  return cells.slice(0, startOffset + daysInMonth > 35 ? 42 : 35);
}
