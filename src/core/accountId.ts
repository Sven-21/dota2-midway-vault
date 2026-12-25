const ID64_BASE = 76561197960265728n;
const MAX_ACCOUNT = 0xffffffffn;

export function parseDotaAccountId(input: string): { ok: true; accountId32: string } | { ok: false; reason: string } {
  const text = input.trim();
  if (!/^\d{1,20}$/.test(text)) return { ok: false, reason: '请输入数字好友 ID 或 SteamID64' };
  const value = BigInt(text);
  const id = value >= ID64_BASE ? value - ID64_BASE : value;
  if (id < 1n || id > MAX_ACCOUNT) return { ok: false, reason: '好友 ID 超出有效范围' };
  return { ok: true, accountId32: id.toString() };
}
