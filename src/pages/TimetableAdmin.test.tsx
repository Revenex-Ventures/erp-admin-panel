import { it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Structure from './Structure';
import { saveTimetableSlot } from '../api';

const profile = vi.hoisted(() => ({ school_id:'s', session_id:'year', role:'PRINCIPAL' }));
vi.mock('../auth', () => ({ useAuth: () => ({ profile }) }));
vi.mock('../api', () => ({
  listClasses: async () => [{id:'c',grade:'10'}],
  listSections: async () => [{id:'sec',class_id:'c',division:'A'}],
  listSubjects: async () => [{id:'sub',name:'English'}],
  listTimetables: async () => [{id:'stable',section_id:'sec',payload:{
    dayOfWeek:'Monday',periodNumber:1,subject:'English',startTime:'09:00',endTime:'09:45',
  }}],
  saveTimetableSlot: vi.fn(async () => {}),
}));

it.each(['PRINCIPAL','ADMIN'])('%s timetable permissions and stable slot identity', async role => {
  profile.role = role;
  const user = userEvent.setup();
  render(<Structure />);
  await user.click(await screen.findByRole('button',{name:'Timetable'}));
  expect(screen.getByText('English')).toBeInTheDocument();
  if (role === 'PRINCIPAL') {
    for (const name of ['Add slot','Edit','Remove']) expect(screen.queryByRole('button',{name})).toBeNull();
    return;
  }
  await user.click(screen.getByRole('button',{name:'Edit'}));
  await user.selectOptions(screen.getByLabelText('Day'),'Tuesday');
  await user.click(screen.getByRole('button',{name:'Save slot'}));
  await waitFor(() => expect(saveTimetableSlot).toHaveBeenCalledWith(
    expect.anything(),expect.objectContaining({id:'stable',payload:expect.objectContaining({dayOfWeek:'Tuesday'})}),true));
});
