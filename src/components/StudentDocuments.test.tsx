import { it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import * as api from '../api';
import type { Student } from '../types';
import StudentDocuments from './StudentDocuments';

vi.mock('../api', () => ({ listEnrolledDocuments: vi.fn(), getSignedDocumentUrl: vi.fn() }));
const ctx = { schoolId: 'school', sessionId: 'session' };
const student = { id:'s1', payload:{ name:'Sample', admissionNumber:'A1' } } as Student;
const show = () => render(<StudentDocuments ctx={ctx} student={student} onClose={() => {}} />);
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.clearAllMocks(); });

it('lists linked files, opens on demand and keeps URLs out of the print copy', async () => {
  vi.mocked(api.listEnrolledDocuments).mockResolvedValue([{ id:'d', category:'PHOTO',
    file:{ name:'photo.pdf', object_path:'private/path' } }] as Awaited<ReturnType<typeof api.listEnrolledDocuments>>);
  const replace = vi.fn();
  vi.spyOn(window, 'open').mockReturnValue({ location:{ replace } } as unknown as Window);
  const print = vi.spyOn(window, 'print').mockImplementation(() => {});
  vi.mocked(api.getSignedDocumentUrl).mockResolvedValue('https://example.invalid/signed');
  show();
  const open = await screen.findByRole('button', { name:'Open' });
  expect(api.listEnrolledDocuments).toHaveBeenCalledWith(ctx,'s1');
  expect(api.getSignedDocumentUrl).not.toHaveBeenCalled();
  fireEvent.click(open);
  await waitFor(() => expect(replace).toHaveBeenCalledWith('https://example.invalid/signed'));
  fireEvent.click(screen.getByText(/Save list as PDF/));
  expect(print).toHaveBeenCalledOnce();
  const page = document.querySelector('.admission-print')!;
  expect(page.textContent).toContain('photo.pdf');
  expect(page.innerHTML).not.toMatch(/signed|private\/path/);
});
it('distinguishes a failed query from an empty list', async () => {
  vi.mocked(api.listEnrolledDocuments).mockRejectedValue(new Error('Access denied'));
  show();
  await screen.findByText('Access denied');
  expect(screen.queryByText(/Save list as PDF/)).toBeNull();
});
