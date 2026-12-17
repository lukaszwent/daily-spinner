import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppRoutes } from './App';
import { SoundProvider } from './audio/SoundContext';
import { I18nProvider } from './i18n/I18nContext';
import { LocalRoomRepository } from './repositories/LocalRoomRepository';

function renderTestApp(
  repo = new LocalRoomRepository(),
  initialEntries = ['/'],
) {
  return {
    repo,
    ...render(
      <I18nProvider initialLang="pl">
        <SoundProvider>
          <MemoryRouter initialEntries={initialEntries}>
            <AppRoutes repository={repo} />
          </MemoryRouter>
        </SoundProvider>
      </I18nProvider>,
    ),
  };
}

describe('Daily Spinner UI integration', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('creates a room, switches PL/EN language, updates probabilities on attendance toggle, spins, and undoes result', async () => {
    const user = userEvent.setup();
    renderTestApp();

    await user.type(
      screen.getByTestId('create-team-name-input'),
      'Squad Falcon',
    );
    await user.type(
      screen.getByTestId('create-initial-members-input'),
      'Ania, Bartek',
    );
    await user.click(screen.getByTestId('create-room-btn'));

    expect(await screen.findByTestId('room-team-name')).toHaveTextContent(
      'Squad Falcon',
    );
    expect(screen.getByTestId('participant-prob-Ania')).toHaveTextContent(
      '50.0%',
    );
    expect(screen.getByTestId('participant-prob-Bartek')).toHaveTextContent(
      '50.0%',
    );

    // Switch language PL -> EN
    await user.click(screen.getByTestId('language-toggle'));
    expect(screen.getByTestId('spin-button')).toHaveTextContent('SPIN');

    // Add Celina and toggle her away
    await user.type(screen.getByTestId('add-participant-input'), 'Celina');
    await user.click(screen.getByTestId('add-participant-submit'));
    expect(screen.getByTestId('participant-prob-Celina')).toHaveTextContent(
      '33.3%',
    );

    await user.click(screen.getByTestId('toggle-participant-Celina'));
    expect(screen.getByTestId('participant-prob-Celina')).toHaveTextContent(
      '0.0%',
    );
    expect(screen.getByTestId('participant-prob-Ania')).toHaveTextContent(
      '50.0%',
    );

    // Spin and wait for WinnerModal (jsdom fast-completes canvas animation in ~120ms)
    await user.click(screen.getByTestId('spin-button'));
    const winnerModal = await screen.findByTestId(
      'winner-modal',
      {},
      { timeout: 2500 },
    );
    expect(winnerModal).toBeInTheDocument();

    const winnerName =
      screen.getByTestId('winner-modal-name').textContent ?? '';
    expect(['Ania', 'Bartek']).toContain(winnerName);

    // Winner's weight halved (0.5 vs 1.0 -> 33.3% vs 66.7%)
    expect(
      screen.getByTestId(`participant-prob-${winnerName}`),
    ).toHaveTextContent('33.3%');

    // Undo from WinnerModal restores 50.0% / 50.0%
    await user.click(screen.getByTestId('winner-modal-undo'));
    await waitFor(() => {
      expect(screen.getByTestId('participant-prob-Ania')).toHaveTextContent(
        '50.0%',
      );
      expect(screen.getByTestId('participant-prob-Bartek')).toHaveTextContent(
        '50.0%',
      );
    });
  });

  it('switches between universal mode names (Wheel, Lucky Reel, Marble Race) without CS jargon and shows loser-leads rule', async () => {
    const user = userEvent.setup();
    const repo = new LocalRoomRepository();
    const { roomId } = await repo.createRoom({
      teamName: 'Modes Team',
      initialParticipants: ['Ania', 'Bartek'],
    });

    renderTestApp(repo, [`/room/${roomId}`]);
    expect(await screen.findByTestId('wheel-visualization')).toBeInTheDocument();

    await user.click(screen.getByTestId('mode-switcher-trigger'));
    const cs2Option = await screen.findByTestId('mode-option-cs2');
    expect(cs2Option).toHaveTextContent('Taśma Losująca');
    expect(cs2Option).not.toHaveTextContent('CS 2');
    await user.click(cs2Option);

    const cs2Viz = await screen.findByTestId('cs2-visualization');
    expect(cs2Viz).toBeInTheDocument();
    // 50% probability tiles use universal Polish rarity label instead of 'Mil-Spec'
    expect(cs2Viz).toHaveTextContent('Powszechny');
    expect(cs2Viz).not.toHaveTextContent('Mil-Spec');

    await user.click(screen.getByTestId('mode-switcher-trigger'));
    const marblesOption = await screen.findByTestId('mode-option-marbles');
    expect(marblesOption).toHaveTextContent('Wyścig Kulek');
    await user.click(marblesOption);

    const marblesViz = await screen.findByTestId('marbles-visualization');
    expect(marblesViz).toBeInTheDocument();
    expect(marblesViz).toHaveTextContent(
      'Ostatnia kulka na torze prowadzi Daily!',
    );
  });

  it('opens and closes the Fullscreen Arena modal instead of +/- zoom controls', async () => {
    const user = userEvent.setup();
    const repo = new LocalRoomRepository();
    const { roomId } = await repo.createRoom({
      teamName: 'Fullscreen Team',
      initialParticipants: ['Ania', 'Bartek', 'Celina'],
    });

    renderTestApp(repo, [`/room/${roomId}`]);
    await screen.findByTestId('wheel-visualization');

    // Old +/- zoom buttons are removed
    expect(screen.queryByTestId('arena-zoom-in')).not.toBeInTheDocument();
    expect(screen.queryByTestId('arena-zoom-out')).not.toBeInTheDocument();
    expect(screen.queryByTestId('arena-zoom-reset')).not.toBeInTheDocument();

    // Toggle fullscreen arena modal on
    await user.click(screen.getByTestId('arena-fullscreen-toggle'));
    expect(
      screen.getByTestId('arena-fullscreen-modal'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('wheel-visualization')).toBeInTheDocument();
    expect(screen.getByTestId('spin-button')).toBeInTheDocument();

    // Pressing Escape closes the fullscreen modal
    await user.keyboard('{Escape}');
    expect(
      screen.queryByTestId('arena-fullscreen-modal'),
    ).not.toBeInTheDocument();
  });

  it('renders an animated accessible loading state while room session is loading', () => {
    class PendingRoomRepository extends LocalRoomRepository {
      override subscribeRoom(): () => void {
        return () => undefined;
      }
      override subscribeHistory(): () => void {
        return () => undefined;
      }
    }

    renderTestApp(new PendingRoomRepository(), ['/room/pendingRoom12']);

    const loader = screen.getByTestId('room-loading-state');
    expect(loader).toBeInTheDocument();
    expect(loader).toHaveAttribute('role', 'status');
  });

  it('enforces 4-digit moderator PIN for roster edits when room is locked', async () => {
    const user = userEvent.setup();
    const repo = new LocalRoomRepository();
    const { roomId } = await repo.createRoom({
      teamName: 'Locked Team',
      initialParticipants: ['Ania', 'Bartek'],
    });

    const { unmount } = renderTestApp(repo, [`/room/${roomId}`]);
    await screen.findByTestId('room-team-name');

    // Open settings and enable PIN 1234
    await user.click(screen.getByTestId('open-settings-btn'));
    await user.click(await screen.findByTestId('settings-pin-toggle'));
    await user.type(screen.getByTestId('settings-pin-input'), '1234');
    await user.click(screen.getByTestId('settings-save-btn'));

    unmount();
    sessionStorage.clear();

    // Re-open in fresh session -> adding participant requires PIN
    renderTestApp(repo, [`/room/${roomId}`]);
    await screen.findByTestId('room-team-name');

    await user.type(screen.getByTestId('add-participant-input'), 'Dawid');
    await user.click(screen.getByTestId('add-participant-submit'));

    expect(await screen.findByTestId('pin-prompt-modal')).toBeInTheDocument();

    // Wrong PIN rejected
    await user.type(screen.getByTestId('pin-prompt-input'), '9999');
    await user.click(screen.getByTestId('pin-prompt-submit'));
    expect(await screen.findByTestId('pin-prompt-error')).toBeInTheDocument();

    // Correct PIN unlocks session and completes pending addParticipant action
    await user.clear(screen.getByTestId('pin-prompt-input'));
    await user.type(screen.getByTestId('pin-prompt-input'), '1234');
    await user.click(screen.getByTestId('pin-prompt-submit'));

    expect(
      await screen.findByTestId('participant-row-Dawid'),
    ).toBeInTheDocument();
  });
});
