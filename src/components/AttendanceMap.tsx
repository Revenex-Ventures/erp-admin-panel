// Colour-coded attendance map: legend + mini month calendar wired to the real
// roll calls saved for the selected section.

const DOW = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

export function AttendanceLegend() {
  return (
    <div className="legend">
      <div><span className="dot g" /> Green - Attendance Taken</div>
      <div><span className="dot r" /> Red - Attendance Not Taken</div>
      <div><span className="dot b" /> Blue - Defined Holiday</div>
      <div><span className="dot gy" /> Grey - Weekly Holiday</div>
    </div>
  );
}

export interface MiniCalendarProps {
  year: number;
  month: number; // 0-based
  markedDays: Set<number>; // days with a saved roll call for this section
  selectedDay: number | null;
}

export function MiniCalendar({ year, month, markedDays, selectedDay }: MiniCalendarProps) {
  const firstDow = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const today = new Date();
  const cells: (number | null)[] = [
    ...Array.from({ length: firstDow }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  const toneFor = (d: number): string => {
    const date = new Date(year, month, d);
    if (date.getDay() === 0) return 'gy'; // weekly holiday
    if (markedDays.has(d)) return 'g';
    if (date < new Date(today.getFullYear(), today.getMonth(), today.getDate())) return 'r';
    return '';
  };
  return (
    <>
      <div className="mc-head">{MONTHS[month]} {year}</div>
      <div className="mc-grid">
        {DOW.map((d) => <span key={d} className="mc-dow">{d}</span>)}
        {cells.map((d, i) => (
          d === null
            ? <span key={`x${i}`} className="mc-cell empty" />
            : <span key={d} className={`mc-cell ${toneFor(d)}${d === selectedDay ? ' sel' : ''}`}>{d}</span>
        ))}
      </div>
      <div className="mc-note">Outlined date is the day being marked.</div>
    </>
  );
}
