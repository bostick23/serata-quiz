import { describe, it, expect } from "vitest";
import { parseTeamCarryOver, parseTeamSession, teamCarryOverKey, teamSessionKey } from "./team-session";

describe("parseTeamSession", () => {
  it("returns the stored session", () => {
    const raw = JSON.stringify({ teamId: "t1", teamName: "A", rejoinToken: "tok" });
    expect(parseTeamSession(raw)).toEqual({ teamId: "t1", teamName: "A", rejoinToken: "tok" });
  });

  it("returns null for missing or corrupted data", () => {
    expect(parseTeamSession(null)).toBeNull();
    expect(parseTeamSession("{not json")).toBeNull();
    expect(parseTeamSession(JSON.stringify({ teamId: "t1" }))).toBeNull();
  });
});

describe("teamSessionKey", () => {
  it("is case-insensitive on the join code", () => {
    expect(teamSessionKey("abc234")).toBe(teamSessionKey("ABC234"));
  });
});

describe("parseTeamCarryOver", () => {
  it("returns name and photo of the carried team", () => {
    expect(parseTeamCarryOver(JSON.stringify({ teamName: "A", photoUrl: "data:image/jpeg;base64,AA" }))).toEqual({
      teamName: "A",
      photoUrl: "data:image/jpeg;base64,AA",
    });
    expect(parseTeamCarryOver(JSON.stringify({ teamName: "A" }))).toEqual({ teamName: "A", photoUrl: null });
  });

  it("returns null for missing, corrupted or nameless data", () => {
    expect(parseTeamCarryOver(null)).toBeNull();
    expect(parseTeamCarryOver("{not json")).toBeNull();
    expect(parseTeamCarryOver(JSON.stringify({ teamName: "  " }))).toBeNull();
  });

  it("uses a key separate from the team session, case-insensitive on the join code", () => {
    expect(teamCarryOverKey("abc234")).toBe(teamCarryOverKey("ABC234"));
    expect(teamCarryOverKey("ABC234")).not.toBe(teamSessionKey("ABC234"));
  });
});
