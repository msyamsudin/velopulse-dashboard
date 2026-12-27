import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '@/i18n';
import { FeedbackProvider, useFeedback } from './FeedbackProvider';

const Harness = () => {
  const { toast, confirm } = useFeedback();
  const [decision, setDecision] = useState('none');

  return (
    <div>
      <button
        type="button"
        onClick={() => toast({ message: 'Workout saved to this device.', tone: 'success' })}
      >
        Show toast
      </button>
      <button
        type="button"
        onClick={() => {
          void confirm({ message: 'Delete this workout?', tone: 'danger' }).then(value => {
            setDecision(String(value));
          });
        }}
      >
        Ask confirmation
      </button>
      <span data-testid="decision">{decision}</span>
    </div>
  );
};

const renderHarness = () => render(
  <I18nProvider>
    <FeedbackProvider>
      <Harness />
    </FeedbackProvider>
  </I18nProvider>
);

beforeEach(() => {
  window.localStorage.setItem('velopulse-locale', 'en');
});

describe('FeedbackProvider', () => {
  it('shows an animated toast and lets the user dismiss it', async () => {
    renderHarness();

    fireEvent.click(screen.getByRole('button', { name: 'Show toast' }));

    expect(await screen.findByText('Workout saved to this device.')).toBeInTheDocument();
    const close = screen.getByRole('button', { name: 'Close' });
    fireEvent.click(close);

    await waitFor(() => {
      expect(screen.queryByText('Workout saved to this device.')).not.toBeInTheDocument();
    });
  });

  it('uses a themed confirmation dialog for cancel and confirm decisions', async () => {
    renderHarness();

    fireEvent.click(screen.getByRole('button', { name: 'Ask confirmation' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Delete this workout?');
    expect(dialog).toHaveTextContent('Confirm action');

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.getByTestId('decision')).toHaveTextContent('false');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Ask confirmation' }));
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => {
      expect(screen.getByTestId('decision')).toHaveTextContent('true');
    });
  });

  it('closes the confirmation dialog on Escape without confirming', async () => {
    renderHarness();

    fireEvent.click(screen.getByRole('button', { name: 'Ask confirmation' }));
    await screen.findByRole('alertdialog');
    fireEvent.keyDown(window, { key: 'Escape' });

    await waitFor(() => {
      expect(screen.getByTestId('decision')).toHaveTextContent('false');
    });
  });
});
