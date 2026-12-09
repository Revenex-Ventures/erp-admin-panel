import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Field, Modal } from './ui';

describe('Field', () => {
  it('connects the label to a single input, select or textarea', async () => {
    render(<><Field label="Full name"><input /></Field><Field label="Notes"><textarea /></Field><Field label="Kind"><select><option>a</option></select></Field></>);
    expect(screen.getByLabelText('Full name')).toBeInstanceOf(HTMLInputElement);
    expect(screen.getByLabelText('Notes')).toBeInstanceOf(HTMLTextAreaElement);
    expect(screen.getByLabelText('Kind')).toBeInstanceOf(HTMLSelectElement);
  });

  it('keeps an id the caller already set', () => {
    render(<Field label="Email"><input id="mine" /></Field>);
    expect(screen.getByLabelText('Email')).toHaveAttribute('id', 'mine');
  });
});

describe('Modal', () => {
  it('is a labelled dialog and closes on Escape', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Modal title="Remove student?" onClose={onClose}><button>Keep</button></Modal>);
    expect(screen.getByRole('dialog', { name: 'Remove student?' })).toHaveAttribute('aria-modal', 'true');
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('moves focus in and keeps Tab inside the dialog', async () => {
    const user = userEvent.setup();
    render(<><button>Outside</button><Modal title="T" onClose={() => {}}><button>First</button><button>Last</button></Modal></>);
    expect(screen.getByRole('button', { name: 'First' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Last' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'First' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Last' })).toHaveFocus();
  });

  it('returns focus to the opener when it closes', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<button>Open</button>);
    const opener = screen.getByRole('button', { name: 'Open' });
    opener.focus();
    rerender(<><button>Open</button><Modal title="T" onClose={() => {}}><button>Inside</button></Modal></>);
    expect(screen.getByRole('button', { name: 'Inside' })).toHaveFocus();
    rerender(<button>Open</button>);
    expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus();
    void user;
  });

  it('only the top dialog reacts to Escape', async () => {
    const outer = vi.fn(); const inner = vi.fn();
    const user = userEvent.setup();
    render(<Modal title="Outer" onClose={outer}><Modal title="Inner" onClose={inner}><button>x</button></Modal></Modal>);
    await user.keyboard('{Escape}');
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
  });
});
