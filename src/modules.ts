export type DirEntry = { name: string; route?: string };

// Flat module directory following the reference ERP's structure: one dense
// always-visible list, active module highlighted, most frequent functions
// pinned as shortcuts. Entries with a route lead to mock-backed prototype
// screens; entries without one are confirmed scope (user decision 2026-11-18:
// the greyed directory + attendance subfeatures are all in the admin module)
// but not built yet - shown readable but inert.
export const DIRECTORY: DirEntry[] = [
  { name: 'Home', route: '/' },
  { name: 'Admissions', route: '/admissions' },
  { name: 'Notification Center', route: '/notifications' },
  { name: 'Attendance', route: '/attendance' },  // local visual concept only - no backend
  { name: 'Reports', route: '/reports' },
  { name: 'Faculty', route: '/faculty' },
  { name: 'Expense', route: '/expense' },
  { name: 'Class Setup', route: '/structure' },
  { name: 'Timetable', route: '/timetable' },
  { name: 'Inventory', route: '/inventory' },
  { name: 'Fees', route: '/fees' },
  { name: 'Scholarship', route: '/scholarship' },
  { name: 'Transport', route: '/transport' },
  { name: 'Settings', route: '/settings' },
  { name: 'Assignments', route: '/assignments' },
  { name: 'Library', route: '/library' },
  { name: 'Calendar & Events', route: '/calendar' },
  { name: 'Notices', route: '/notices' },
  { name: 'Leave Management', route: '/approvals' },
  { name: 'Exams & Marks', route: '/exams' },
  { name: 'Study Materials', route: '/materials' },
  { name: 'Accounts & Access', route: '/accounts' },
  { name: 'Activity Log', route: '/activity' },
  { name: 'Receipts', route: '/receipts' },
  { name: 'Next Year Fees', route: '/next-year-fees' },
  { name: 'Voucher / Counter Billing', route: '/counter-billing' },
  { name: 'Documents', route: '/documents' },
  { name: 'Parent Links', route: '/parent-links' },
  { name: 'School Info', route: '/school' },
  { name: 'PTA', route: '/pta' },
];

// Pinned shortcuts, mirroring the reference's PROFILE / ADMISSION / FEES /
// NEXT YEAR FEES row. Entries without a route are in scope but not built yet.
export const SHORTCUTS: DirEntry[] = [
  { name: 'Profile', route: '/accounts' },
  { name: 'Admission', route: '/admissions' },
  { name: 'Fees', route: '/fees' },
  { name: 'Next Year Fees', route: '/next-year-fees' },
];

// Internal mapping note: this directory mirrors the reference screenshot's
// structure but does NOT claim to reproduce its full ~50-link catalogue.
// Reference items intentionally not mapped (retained for future scoping):
// HRM, Counselling, Hostel, Gallery, Website, Class Test, New CCE,
// Nirgam Document variants, Question Bank, Quiz, LMS Admin, Dynamic Form,
// Staff Shifts, Doc Repository, Campaign Fees, Tally, Changelog, Help,
// Support, Our Products, Principal Dashboard / Admin Dashboard links,
// Update Password, Logout, machine attendance / RFID punch sub-tabs,
// help videos, support rails, and the SMS/Email channel checkboxes.

// Grouped menubar: secondary navigation organised into dropdown groups so the
// panel never shows every feature at once (user feedback 2026-11-18: the flat
// directory wall was overwhelming). Same entries as DIRECTORY, same scope
// status - only the presentation is grouped.
export const MENUS: { label: string; entries: DirEntry[] }[] = [
  {
    label: 'Academics',
    entries: [
      { name: 'Attendance', route: '/attendance' },
      { name: 'Leave Management', route: '/approvals' },
      { name: 'Class Setup', route: '/structure' },
      { name: 'Timetable', route: '/timetable' },
      { name: 'Assignments', route: '/assignments' },
      { name: 'Exams & Marks', route: '/exams' },
      { name: 'Study Materials', route: '/materials' },
      { name: 'Calendar & Events', route: '/calendar' },
    ],
  },
  {
    label: 'Finance',
    entries: [
      { name: 'Fees', route: '/fees' },
      { name: 'Receipts', route: '/receipts' },
      { name: 'Next Year Fees', route: '/next-year-fees' },
      { name: 'Expense', route: '/expense' },
      { name: 'Scholarship', route: '/scholarship' },
      { name: 'Voucher / Counter Billing', route: '/counter-billing' },
    ],
  },
  {
    label: 'People',
    entries: [
      { name: 'Admissions', route: '/admissions' },
      { name: 'Faculty', route: '/faculty' },
      { name: 'Parent Links', route: '/parent-links' },
      { name: 'PTA', route: '/pta' },
    ],
  },
  {
    label: 'School',
    entries: [
      { name: 'Notices', route: '/notices' },
      { name: 'Notification Center', route: '/notifications' },
      { name: 'Library', route: '/library' },
      { name: 'Inventory', route: '/inventory' },
      { name: 'Transport', route: '/transport' },
      { name: 'Documents', route: '/documents' },
      { name: 'School Info', route: '/school' },
    ],
  },
  {
    label: 'System',
    entries: [
      { name: 'Reports', route: '/reports' },
      { name: 'Accounts & Access', route: '/accounts' },
      { name: 'Activity Log', route: '/activity' },
      { name: 'Settings', route: '/settings' },
    ],
  },
];
