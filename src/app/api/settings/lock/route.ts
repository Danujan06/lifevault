import { NextResponse, type NextRequest } from "next/server";
import { audit, auditContextFrom } from "@/server/audit";
import { isSecureUrl } from "@/server/auth/cookies";
import { requireApi, setUnlocked } from "@/server/auth/session";
import { readJson, route } from "@/server/http";
import { deviceKind, getLockSettings, lockSettingsInput, setLockSettings } from "@/server/lock-settings";

/** Auto-lock times for phones and for computers, and which one this device uses. */
export const GET = route(async (req: NextRequest) => {
  await requireApi(req);
  return NextResponse.json({ settings: await getLockSettings(), thisDevice: deviceKind(req.headers.get("user-agent")) });
});

export const PUT = route(async (req: NextRequest) => {
  const { session } = await requireApi(req);
  const settings = lockSettingsInput.parse(await readJson(req));
  await setLockSettings(settings);
  await audit("settings.lock", auditContextFrom(req), {
    detail: `phone=${settings.phone.idleMinutes}m/${settings.phone.awaySeconds}s computer=${settings.computer.idleMinutes}m/${settings.computer.awaySeconds}s`,
  });
  const res = NextResponse.json({ settings, thisDevice: deviceKind(req.headers.get("user-agent")) });
  // Re-issue this device's unlock cookie so the new idle time applies straight away.
  await setUnlocked(res, session.sid, isSecureUrl(req.nextUrl), req.headers.get("user-agent"));
  return res;
});
