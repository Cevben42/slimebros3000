import { MAP_OPTIONS } from '../game/config';
import { LobbyInfo, MapId } from '../game/types';

function mapLabel(mapId: MapId): string {
  return MAP_OPTIONS.find((m) => m.id === mapId)?.label ?? mapId;
}

interface LobbyChoiceProps {
  selectedMapId: MapId;
  onCreateLobby: () => void;
  onOpenJoinBrowser: () => void;
  onBack: () => void;
}

export function LobbyChoice({
  selectedMapId,
  onCreateLobby,
  onOpenJoinBrowser,
  onBack,
}: LobbyChoiceProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#4e9645] p-4">
      <div className="w-full max-w-md border-2 border-neutral-900 bg-white p-6 text-center shadow-[6px_6px_0px_0px_#18181b]">
        <h2 className="text-2xl font-black uppercase text-neutral-900">Play Lobby</h2>
        <p className="mt-1 text-xs font-bold text-neutral-600 uppercase">
          Selected Map: {mapLabel(selectedMapId)}
        </p>

        <div className="mt-6 flex flex-col gap-3">
          <button
            type="button"
            onClick={onCreateLobby}
            className="cursor-pointer border-2 border-neutral-900 bg-blue-600 px-6 py-3.5 text-base font-black uppercase text-white hover:bg-blue-700"
          >
            Create Lobby
          </button>
          <button
            type="button"
            onClick={onOpenJoinBrowser}
            className="cursor-pointer border-2 border-neutral-900 bg-amber-300 px-6 py-3.5 text-base font-black uppercase text-neutral-900 hover:bg-amber-400"
          >
            Join Lobby
          </button>
          <button
            type="button"
            onClick={onBack}
            className="mt-2 cursor-pointer border-2 border-neutral-900 bg-neutral-100 px-4 py-2 text-xs font-bold uppercase text-neutral-900 hover:bg-neutral-200"
          >
            Back to Menu
          </button>
        </div>
      </div>
    </div>
  );
}

interface LobbyBrowserProps {
  lobbies: LobbyInfo[];
  onJoin: (lobbyId: string) => void;
  onCreateInstead: () => void;
  onBack: () => void;
}

export function LobbyBrowser({ lobbies, onJoin, onCreateInstead, onBack }: LobbyBrowserProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#4e9645] p-4">
      <div className="w-full max-w-lg border-2 border-neutral-900 bg-white p-6 shadow-[6px_6px_0px_0px_#18181b]">
        <div className="flex items-center justify-between border-b-2 border-neutral-900 pb-3">
          <h2 className="text-xl font-black uppercase text-neutral-900">Active Lobbies</h2>
          <button
            type="button"
            onClick={onBack}
            className="cursor-pointer border-2 border-neutral-900 bg-neutral-100 px-3 py-1 text-xs font-bold uppercase hover:bg-neutral-200"
          >
            Back
          </button>
        </div>

        <div className="mt-4 max-h-72 space-y-2 overflow-y-auto">
          {lobbies.length === 0 ? (
            <div className="border border-dashed border-neutral-400 bg-neutral-50 p-6 text-center text-xs text-neutral-600">
              No active lobbies right now. Empty lobbies delete automatically.
            </div>
          ) : (
            lobbies.map((lobby) => {
              const full = lobby.playerIds.length >= lobby.maxPlayers;
              return (
                <div
                  key={lobby.id}
                  className="flex items-center justify-between border-2 border-neutral-900 bg-neutral-50 px-3 py-2.5"
                >
                  <div className="text-left">
                    <div className="text-sm font-black text-neutral-900">{lobby.name}</div>
                    <div className="text-[11px] font-bold text-neutral-600 uppercase">
                      Map: {mapLabel(lobby.resolvedMapId)} · Players: {lobby.playerIds.length}/{lobby.maxPlayers}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={full}
                    onClick={() => onJoin(lobby.id)}
                    className={`border-2 border-neutral-900 px-4 py-1.5 text-xs font-black uppercase ${
                      full
                        ? 'cursor-not-allowed bg-neutral-200 text-neutral-500'
                        : 'cursor-pointer bg-blue-600 text-white hover:bg-blue-700'
                    }`}
                  >
                    {full ? 'Full' : 'Join'}
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="mt-4 border-t border-neutral-200 pt-3 flex justify-center">
          <button
            type="button"
            onClick={onCreateInstead}
            className="cursor-pointer border-2 border-neutral-900 bg-amber-300 px-5 py-2 text-xs font-black uppercase text-neutral-900 hover:bg-amber-400"
          >
            Create New Lobby
          </button>
        </div>
      </div>
    </div>
  );
}

interface LobbyWaitOverlayProps {
  lobbyName: string;
  mapId: MapId;
  playerCount: number;
  maxPlayers: number;
  waitRemaining: number;
  voteCount: number;
  hasVoted: boolean;
  onStartOrVote: () => void;
  onLeave: () => void;
}

export function LobbyWaitOverlay({
  lobbyName,
  mapId,
  playerCount,
  maxPlayers,
  waitRemaining,
  voteCount,
  hasVoted,
  onStartOrVote,
  onLeave,
}: LobbyWaitOverlayProps) {
  const isSolo = playerCount <= 1;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-20 flex justify-center px-3">
      <div className="pointer-events-auto flex w-full max-w-md flex-col items-center gap-2 border-2 border-neutral-900 bg-white/95 p-3.5 text-center shadow-[5px_5px_0px_0px_#18181b]">
        <div className="flex w-full items-center justify-between text-[11px] font-black uppercase text-neutral-700">
          <span>{lobbyName} · {mapLabel(mapId)}</span>
          <span>Players: {playerCount}/{maxPlayers}</span>
        </div>

        <div className="text-sm font-black text-neutral-900">
          Waiting for players... <span className="text-blue-700">{Math.ceil(waitRemaining)}s</span>
        </div>
        <div className="text-[11px] text-neutral-600">
          Move around while you wait! Curnocopia is in the center of the map.
        </div>

        <div className="mt-1 flex w-full gap-2">
          <button
            type="button"
            onClick={onStartOrVote}
            className={`flex-1 cursor-pointer border-2 border-neutral-900 px-4 py-2 text-xs font-black uppercase ${
              hasVoted && !isSolo
                ? 'bg-emerald-500 text-white'
                : 'bg-blue-600 text-white hover:bg-blue-700'
            }`}
          >
            {isSolo
              ? 'Start Now'
              : hasVoted
                ? `Voted to Start (${voteCount}/${playerCount})`
                : `Vote to Start (${voteCount}/${playerCount})`}
          </button>
          <button
            type="button"
            onClick={onLeave}
            className="cursor-pointer border-2 border-neutral-900 bg-neutral-100 px-4 py-2 text-xs font-bold uppercase text-neutral-900 hover:bg-neutral-200"
          >
            Leave
          </button>
        </div>
      </div>
    </div>
  );
}
