import { ArrowRight, Clock, Loader2, PlusCircle, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Header } from '../components/layout/Header';
import { extractRoomCode, useRecentRooms } from '../hooks/useRecentRooms';
import { useI18n } from '../i18n/I18nContext';
import type { RoomRepository } from '../repositories/RoomRepository';

interface HomePageProps {
  repository: RoomRepository;
}

export function HomePage({ repository }: HomePageProps) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { recentRooms, recordRoomVisit, removeRecentRoom } = useRecentRooms();

  const [teamName, setTeamName] = useState('');
  const [initialMembersRaw, setInitialMembersRaw] = useState('');
  const [creating, setCreating] = useState(false);

  const [joinInput, setJoinInput] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);

  const handleCreateRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (creating) {
      return;
    }
    setCreating(true);
    try {
      const initialParticipants = initialMembersRaw
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);

      const { roomId, room } = await repository.createRoom({
        teamName: teamName.trim() || 'Daily Standup',
        initialParticipants,
      });
      recordRoomVisit(roomId, room.meta.teamName);
      void navigate(`/room/${roomId}`);
    } finally {
      setCreating(false);
    }
  };

  const handleJoinRoom = (e: FormEvent) => {
    e.preventDefault();
    const code = extractRoomCode(joinInput);
    if (code.length < 4) {
      setJoinError(t('invalidRoomCode'));
      return;
    }
    setJoinError(null);
    void navigate(`/room/${code}`);
  };

  return (
    <div className="flex min-h-screen flex-col gap-8 px-4 py-6 sm:px-6">
      <Header repositoryKind={repository.kind} />

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-8 pb-12">
        <div className="text-center">
          <h1 className="text-3xl font-extrabold tracking-tight text-[#F8FAFC] sm:text-5xl">
            {t('appTitle')}
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-base text-[#CBD5E1] sm:text-lg">
            {t('appSubtitle')}
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {/* Create new team */}
          <section className="glass-panel flex flex-col justify-between p-6">
            <div>
              <h2 className="flex items-center gap-2 text-xl font-bold text-[#F8FAFC]">
                <PlusCircle
                  className="h-5 w-5 text-[#38BDF8]"
                  aria-hidden="true"
                />
                <span>{t('createTeamTitle')}</span>
              </h2>
              <p className="mt-1 text-sm text-[#CBD5E1]">
                {t('createTeamDesc')}
              </p>

              <form
                id="create-room-form"
                onSubmit={(e) => void handleCreateRoom(e)}
                className="mt-5 flex flex-col gap-4"
              >
                <div>
                  <label
                    htmlFor="team-name-input"
                    className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
                  >
                    {t('teamNameLabel')}
                  </label>
                  <input
                    id="team-name-input"
                    type="text"
                    maxLength={50}
                    value={teamName}
                    data-testid="create-team-name-input"
                    onChange={(e) => setTeamName(e.target.value)}
                    placeholder={t('teamNamePlaceholder')}
                    className="w-full rounded-xl border border-white/15 bg-[#081424]/60 px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder-[#CBD5E1]/50"
                  />
                </div>

                <div>
                  <label
                    htmlFor="initial-members-input"
                    className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
                  >
                    {t('initialMembersLabel')}
                  </label>
                  <textarea
                    id="initial-members-input"
                    rows={3}
                    value={initialMembersRaw}
                    data-testid="create-initial-members-input"
                    onChange={(e) => setInitialMembersRaw(e.target.value)}
                    placeholder={t('initialMembersPlaceholder')}
                    className="w-full resize-none rounded-xl border border-white/15 bg-[#081424]/60 px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder-[#CBD5E1]/50"
                  />
                </div>
              </form>
            </div>

            <button
              type="submit"
              form="create-room-form"
              disabled={creating}
              data-testid="create-room-btn"
              className="btn-spin-primary mt-5 inline-flex w-full items-center justify-center gap-2 px-5 py-3 text-sm font-bold"
            >
              {creating && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              <span>
                {creating ? t('creatingRoomBtn') : t('createRoomBtn')}
              </span>
              {!creating && (
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </section>

          {/* Join existing room + recent rooms */}
          <div className="flex flex-col gap-6">
            <section className="glass-panel p-6">
              <h2 className="text-xl font-bold text-[#F8FAFC]">
                {t('joinRoomTitle')}
              </h2>
              <p className="mt-1 text-sm text-[#CBD5E1]">
                {t('joinRoomDesc')}
              </p>

              <form onSubmit={handleJoinRoom} className="mt-5 flex flex-col gap-3">
                <div>
                  <label
                    htmlFor="join-room-code"
                    className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
                  >
                    {t('roomCodeLabel')}
                  </label>
                  <input
                    id="join-room-code"
                    type="text"
                    value={joinInput}
                    data-testid="join-room-input"
                    onChange={(e) => setJoinInput(e.target.value)}
                    placeholder={t('roomCodePlaceholder')}
                    className="w-full rounded-xl border border-white/15 bg-[#081424]/60 px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder-[#CBD5E1]/50"
                  />
                  {joinError && (
                    <p className="mt-1.5 text-xs font-medium text-[#FB7185]">
                      {joinError}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  data-testid="join-room-btn"
                  className="btn-glass-secondary inline-flex w-full items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold"
                >
                  <span>{t('joinRoomBtn')}</span>
                  <ArrowRight className="h-4 w-4 text-[#7DD3FC]" aria-hidden="true" />
                </button>
              </form>
            </section>

            {recentRooms.length > 0 && (
              <section className="glass-panel p-5">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#7DD3FC]">
                  <Clock className="h-4 w-4" aria-hidden="true" />
                  <span>{t('recentRoomsTitle')}</span>
                </h3>

                <ul className="mt-3 flex flex-col gap-2">
                  {recentRooms.map((item) => (
                    <li
                      key={item.roomId}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#081424]/45 px-3 py-2"
                    >
                      <Link
                        to={`/room/${item.roomId}`}
                        className="min-w-0 flex-1 hover:opacity-90"
                      >
                        <p className="truncate text-sm font-semibold text-[#F8FAFC]">
                          {item.teamName}
                        </p>
                        <p className="font-mono text-xs text-[#7DD3FC]">
                          #{item.roomId}
                        </p>
                      </Link>
                      <button
                        type="button"
                        onClick={() => removeRecentRoom(item.roomId)}
                        aria-label={t('removeRecentAria')}
                        className="btn-glass-danger inline-flex h-7 w-7 items-center justify-center rounded-lg"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
