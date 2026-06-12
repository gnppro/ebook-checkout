import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StoryFormStep } from '../components/checkout/story-form-step';
import { mockEbook } from './test-utils';

describe('StoryFormStep', () => {
  it('renders one form field per ebook variable', () => {
    render(
      <StoryFormStep ebook={mockEbook} defaultValues={{}} onSubmit={vi.fn()} />,
    );

    expect(screen.getByLabelText(/Protagonist Name/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Home City/)).toBeInTheDocument();
  });

  it('shows a validation error and blocks submit when a required field is empty', async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(
      <StoryFormStep ebook={mockEbook} defaultValues={{}} onSubmit={onSubmit} />,
    );

    await user.click(screen.getByRole('button', { name: /continue to review/i }));

    expect(
      await screen.findByText(/Protagonist Name must be at least 2 characters/),
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('updates the live preview as the user types', async () => {
    const user = userEvent.setup();
    render(
      <StoryFormStep ebook={mockEbook} defaultValues={{}} onSubmit={vi.fn()} />,
    );

    await user.type(screen.getByLabelText(/Protagonist Name/), 'Emma');

    const previews = screen.getAllByTestId('story-preview');
    expect(previews.length).toBeGreaterThan(0);
    for (const preview of previews) {
      expect(within(preview).getAllByText('Emma').length).toBeGreaterThan(0);
    }
  });

  it('submits cleaned values (empty optional fields dropped) when valid', async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(
      <StoryFormStep ebook={mockEbook} defaultValues={{}} onSubmit={onSubmit} />,
    );

    await user.type(screen.getByLabelText(/Protagonist Name/), 'Emma');
    await user.click(screen.getByRole('button', { name: /continue to review/i }));

    expect(onSubmit).toHaveBeenCalledWith({ protagonistName: 'Emma' });
  });
});
