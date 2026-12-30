import { GAME_CONFIG, resolveMapId } from './config';
import { LobbyInfo, MapId } from './types';

const STORAGE_KEY = 'slime_bros_3000_lobbies_v1';
const CHANNEL_NAME = 'slime_bros_3000_lobby_channel';

/**
 * Cross-tab synchronized lobby registry using localStorage + BroadcastChannel.
 * Supports creating/joining lobbies (up to 6 players), live player counts,
 * multi-player start voting, and automatic deletion when 0 players remain.
 */
export class LobbyManager {
  readonly localPlayerId: string;
  private channel: BroadcastChannel | null = null;
  private listeners = new Set<(lobbies: LobbyInfo[]) => void>();
  private currentLobbyId: string | null = null;

  constructor() {
    this.localPlayerId = `p_${Math.random().toString(36).slice(2, 9)}`;
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(CHANNEL_NAME);
      this.channel.onmessage = () => this.notifyListeners();
    }
    window.addEventListener('storage', this.handleStorage);
    window.addEventListener('beforeunload', this.handleUnload);
  }

  destroy(): void {
    this.leaveCurrentLobby();
    this.channel?.close();
    window.removeEventListener('storage', this.handleStorage);
    window.removeEventListener('beforeunload', this.handleUnload);
  }

  private handleStorage = (e: StorageEvent): void => {
    if (e.key === STORAGE_KEY) this.notifyListeners();
  };

  private handleUnload = (): void => {
    this.leaveCurrentLobby();
  };

  subscribe(fn: (lobbies: LobbyInfo[]) => void): () => void {
    this.listeners.add(fn);
    fn(this.getLobbies());
    return () => {
      this.listeners.delete(fn);
    };
  }

  private notifyListeners(): void {
    const list = this.getLobbies();
    for (const fn of this.listeners) fn(list);
  }

  private readRaw(): LobbyInfo[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      // Filter out empty lobbies (auto-delete rule) or stale tabs (> 5 min untouched)
      const now = Date.now();
      return parsed.filter(
        (l: LobbyInfo) => l && Array.isArray(l.playerIds) && l.playerIds.length > 0 && now - l.updatedAt < 5 * 60 * 1000,
      );
    } catch {
      return [];
    }
  }

  private writeRaw(lobbies: LobbyInfo[]): void {
    // Always prune lobbies with 0 players
    const cleaned = lobbies.filter((l) => l.playerIds.length > 0);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cleaned));
    } catch {
      // Ignore storage quota issues
    }
    this.channel?.postMessage({ ts: Date.now() });
    this.notifyListeners();
  }

  getLobbies(): LobbyInfo[] {
    return this.readRaw();
  }

  getLobby(id: string): LobbyInfo | null {
    return this.readRaw().find((l) => l.id === id) ?? null;
  }

  createLobby(mapId: MapId): LobbyInfo {
    this.leaveCurrentLobby();
    const list = this.readRaw();
    const code = Math.random().toString(36).slice(2, 6).toUpperCase();
    const lobby: LobbyInfo = {
      id: `lobby_${Date.now()}_${code}`,
      name: `Room ${code}`,
      mapId,
      resolvedMapId: resolveMapId(mapId),
      playerIds: [this.localPlayerId],
      voteStartIds: [],
      maxPlayers: GAME_CONFIG.lobbyMaxPlayers,
      started: false,
      waitRemaining: GAME_CONFIG.lobbyWaitDurationSeconds,
      updatedAt: Date.now(),
    };
    list.unshift(lobby);
    this.currentLobbyId = lobby.id;
    this.writeRaw(list);
    return lobby;
  }

  joinLobby(lobbyId: string): LobbyInfo | null {
    const list = this.readRaw();
    const target = list.find((l) => l.id === lobbyId);
    if (!target || target.playerIds.length >= target.maxPlayers) return null;
    this.leaveCurrentLobby();
    const fresh = this.readRaw();
    const found = fresh.find((l) => l.id === lobbyId);
    if (!found) return null;
    if (!found.playerIds.includes(this.localPlayerId)) {
      found.playerIds.push(this.localPlayerId);
    }
    found.updatedAt = Date.now();
    this.currentLobbyId = found.id;
    this.writeRaw(fresh);
    return found;
  }

  toggleStartVote(lobbyId: string): { started: boolean; votes: number; needed: number } {
    const list = this.readRaw();
    const found = list.find((l) => l.id === lobbyId);
    if (!found) return { started: true, votes: 1, needed: 1 };

    if (found.playerIds.length <= 1) {
      found.started = true;
      found.updatedAt = Date.now();
      this.writeRaw(list);
      return { started: true, votes: 1, needed: 1 };
    }

    if (found.voteStartIds.includes(this.localPlayerId)) {
      found.voteStartIds = found.voteStartIds.filter((id) => id !== this.localPlayerId);
    } else {
      found.voteStartIds.push(this.localPlayerId);
    }

    const needed = found.playerIds.length;
    const votes = found.voteStartIds.filter((id) => found.playerIds.includes(id)).length;
    if (votes >= needed) {
      found.started = true;
    }
    found.updatedAt = Date.now();
    this.writeRaw(list);
    return { started: found.started, votes, needed };
  }

  markStarted(lobbyId: string): void {
    const list = this.readRaw();
    const found = list.find((l) => l.id === lobbyId);
    if (!found) return;
    found.started = true;
    found.updatedAt = Date.now();
    this.writeRaw(list);
  }

  leaveCurrentLobby(): void {
    if (!this.currentLobbyId) return;
    const idToLeave = this.currentLobbyId;
    this.currentLobbyId = null;

    const list = this.readRaw();
    const updated = list
      .map((l) => {
        if (l.id !== idToLeave) return l;
        return {
          ...l,
          playerIds: l.playerIds.filter((pid) => pid !== this.localPlayerId),
          voteStartIds: l.voteStartIds.filter((pid) => pid !== this.localPlayerId),
          updatedAt: Date.now(),
        };
      })
      .filter((l) => l.playerIds.length > 0); // Delete lobby immediately when empty

    this.writeRaw(updated);
  }
}
