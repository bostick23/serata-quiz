/**
 * Remembers on the player's device which team they joined, with the secret
 * rejoin token, so a refresh or a dropped connection gets them back into the
 * same team (and score) automatically.
 */
export interface TeamSession {
  teamId: string;
  teamName: string;
  rejoinToken: string;
}

export function teamSessionKey(joinCode: string): string {
  return `serata-quiz:team:${joinCode.toUpperCase()}`;
}

export function parseTeamSession(raw: string | null): TeamSession | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<TeamSession>;
    if (typeof data.teamId === "string" && typeof data.teamName === "string" && typeof data.rejoinToken === "string") {
      return { teamId: data.teamId, teamName: data.teamName, rejoinToken: data.rejoinToken };
    }
  } catch {
    // corrupted value: treat as absent
  }
  return null;
}

// Storage can be unavailable (private mode, blocked site data): every access is best-effort.

export function loadTeamSession(joinCode: string): TeamSession | null {
  try {
    return parseTeamSession(window.localStorage.getItem(teamSessionKey(joinCode)));
  } catch {
    return null;
  }
}

export function saveTeamSession(joinCode: string, session: TeamSession): void {
  try {
    window.localStorage.setItem(teamSessionKey(joinCode), JSON.stringify(session));
  } catch {
    // ignore
  }
}

export function clearTeamSession(joinCode: string): void {
  try {
    window.localStorage.removeItem(teamSessionKey(joinCode));
  } catch {
    // ignore
  }
}

/**
 * Team carried over to the next game the host launched: name and photo the
 * player's device uses to join the new game automatically (issue #15).
 */
export interface TeamCarryOver {
  teamName: string;
  photoUrl: string | null;
}

export function teamCarryOverKey(joinCode: string): string {
  return `serata-quiz:carry:${joinCode.toUpperCase()}`;
}

export function parseTeamCarryOver(raw: string | null): TeamCarryOver | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<TeamCarryOver>;
    if (typeof data.teamName === "string" && data.teamName.trim() !== "") {
      return { teamName: data.teamName, photoUrl: typeof data.photoUrl === "string" ? data.photoUrl : null };
    }
  } catch {
    // corrupted value: treat as absent
  }
  return null;
}

export function loadTeamCarryOver(joinCode: string): TeamCarryOver | null {
  try {
    return parseTeamCarryOver(window.localStorage.getItem(teamCarryOverKey(joinCode)));
  } catch {
    return null;
  }
}

export function saveTeamCarryOver(joinCode: string, carry: TeamCarryOver): void {
  try {
    window.localStorage.setItem(teamCarryOverKey(joinCode), JSON.stringify(carry));
  } catch {
    // ignore
  }
}

export function clearTeamCarryOver(joinCode: string): void {
  try {
    window.localStorage.removeItem(teamCarryOverKey(joinCode));
  } catch {
    // ignore
  }
}
