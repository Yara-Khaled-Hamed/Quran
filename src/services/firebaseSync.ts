import type { AppDB, Group, GroupSchedulesEntry, Member, Partnership, SessionData } from '../types';
import { uid } from '../utils/arabic';

const CLOUD_DB_URL = 'https://quran-attendence-default-rtdb.firebaseio.com';
const CLOUD_BASE = CLOUD_DB_URL.trim().replace(/\/+$/, '');
export const STORAGE_KEY = 'taahadu_qoran_app_v1';
export const SESSION_KEY = 'taahadu_session_v1';
export const GUIDE_STORAGE_KEY = 'taahadu_hide_guide_v1';
export const THEME_STORAGE_KEY = 'taahadu_theme_v1';

export const defaultData: AppDB = {
  headSupervisor: { name: 'المشرف الرئيسي', password: '123' },
  schedulesPassword: '123',
  groups: [
    {
      id: 'g1',
      name: 'جروب الفجر - تعاهدوا القرءان',
      supervisors: [
        { id: 's1', name: 'أحمد', password: '123' },
        { id: 's2', name: 'محمود', password: '123' },
      ],
      absenceStartDate: '',
    },
    {
      id: 'g2',
      name: 'جروب الهمة - تعاهدوا القرءان',
      supervisors: [{ id: 's3', name: 'سارة', password: '123' }],
      absenceStartDate: '',
    },
  ],
  members: [
    { id: 'm1', groupId: 'g1', name: 'عبد الرحمن محمد', recitationOnly: false },
    { id: 'm2', groupId: 'g1', name: 'يوسف إبراهيم', recitationOnly: false },
    { id: 'm3', groupId: 'g1', name: 'معاذ علي', recitationOnly: false },
    { id: 'm4', groupId: 'g1', name: 'عمر حسن', recitationOnly: false },
    { id: 'm5', groupId: 'g1', name: 'حمزة طارق', recitationOnly: false },
    { id: 'm6', groupId: 'g2', name: 'مريم خالد', recitationOnly: false },
    { id: 'm7', groupId: 'g2', name: 'فاطمة محمود', recitationOnly: false },
    { id: 'm8', groupId: 'g2', name: 'عائشة سعد', recitationOnly: false },
  ],
  partnerships: [
    { id: 'p1', groupId: 'g1', number: 1, memberIds: ['m1', 'm2'] },
    { id: 'p2', groupId: 'g1', number: 2, memberIds: ['m3', 'm4', 'm5'] },
    { id: 'p3', groupId: 'g2', number: 1, memberIds: ['m6', 'm7', 'm8'] },
  ],
  attendance: {},
  schedules: {},
};

function objToArray<T>(val: unknown): T[] {
  if (Array.isArray(val)) return val.filter(Boolean) as T[];
  if (val && typeof val === 'object') return Object.values(val).filter(Boolean) as T[];
  return [];
}

function normalizeSchedulesMap(raw: unknown): Record<string, GroupSchedulesEntry> {
  const out: Record<string, GroupSchedulesEntry> = {};
  if (!raw || typeof raw !== 'object') return out;
  const rawObj = raw as Record<string, Record<string, unknown>>;
  Object.keys(rawObj).forEach((gId) => {
    const entry = rawObj[gId];
    if (!entry || typeof entry !== 'object') return;
    const rawPlan = entry.plan as Record<string, unknown> | null | undefined;
    const plan = rawPlan
      ? {
          ...(rawPlan as unknown as GroupSchedulesEntry['plan']),
          daysOfWeek: objToArray<number>(rawPlan.daysOfWeek)
            .map(Number)
            .filter((n) => !Number.isNaN(n)),
        }
      : null;
    if (plan && (!plan.daysOfWeek || !plan.daysOfWeek.length)) {
      plan.daysOfWeek = [6, 0, 1, 2, 3, 4];
    }
    const months: GroupSchedulesEntry['months'] = {};
    const rawMonths = entry.months as Record<string, Record<string, unknown>> | undefined;
    if (rawMonths && typeof rawMonths === 'object') {
      Object.keys(rawMonths).forEach((mk) => {
        const mObj = rawMonths[mk];
        if (mObj && typeof mObj === 'object') {
          months[mk] = {
            ...(mObj as unknown as GroupSchedulesEntry['months'][string]),
            rows: objToArray(mObj.rows),
          };
        }
      });
    }
    out[gId] = { plan: plan as GroupSchedulesEntry['plan'], months };
  });
  return out;
}

export function normalizeDB(rawData: unknown): AppDB {
  const data = (rawData || {}) as Record<string, unknown>;
  const rawGroups = objToArray<Record<string, unknown>>(data.groups);
  const out: AppDB = {
    headSupervisor: (data.headSupervisor as AppDB['headSupervisor']) || { name: 'المشرف الرئيسي', password: '123' },
    schedulesPassword:
      data.schedulesPassword !== undefined && data.schedulesPassword !== '' ? String(data.schedulesPassword) : '123',
    groups: rawGroups.map((g) => ({
      id: String(g.id),
      name: String(g.name || ''),
      password: g.password ? String(g.password) : undefined,
      supervisors: g.supervisors
        ? objToArray(g.supervisors)
        : [
            {
              id: uid('s'),
              name: String(g.supervisorName || 'مشرف'),
              password: g.password !== undefined && g.password !== '' ? String(g.password) : '123',
            },
          ],
      absenceStartDate: String(g.absenceStartDate || ''),
    })),
    members: objToArray<Member>(data.members).map((m) => ({
      ...m,
      recitationOnly: Boolean(m.recitationOnly),
      ...(m.phone ? { phone: String(m.phone).trim() } : {}),
      ...(m.followUpResetDate ? { followUpResetDate: String(m.followUpResetDate) } : {}),
    })),
    partnerships: objToArray<Partnership>(data.partnerships).map((p) => ({
      ...p,
      memberIds: objToArray<string>(p.memberIds),
    })),
    attendance: (data.attendance as AppDB['attendance']) || {},
    schedules: normalizeSchedulesMap(data.schedules),
  };

  const counts: Record<string, number> = {};
  out.partnerships.forEach((p) => {
    if (!p.number) {
      counts[p.groupId] = (counts[p.groupId] || 0) + 1;
      p.number = counts[p.groupId];
    }
  });
  return out;
}

export function toCloudFormat(localDb: AppDB) {
  const groupsMap: Record<string, unknown> = {};
  const membersMap: Record<string, Member> = {};
  const partsMap: Record<string, Partnership> = {};

  localDb.groups.forEach((g) => {
    const supsMap: Record<string, unknown> = {};
    (g.supervisors || []).forEach((s) => {
      supsMap[s.id] = s;
    });
    groupsMap[g.id] = {
      id: g.id,
      name: g.name,
      ...(g.password ? { password: g.password } : {}),
      supervisors: supsMap,
      absenceStartDate: g.absenceStartDate || '',
    };
  });

  localDb.members.forEach((m) => {
    membersMap[m.id] = m;
  });
  localDb.partnerships.forEach((p) => {
    partsMap[p.id] = p;
  });

  return {
    headSupervisor: localDb.headSupervisor,
    schedulesPassword: localDb.schedulesPassword || '123',
    groups: groupsMap,
    members: membersMap,
    partnerships: partsMap,
    attendance: localDb.attendance || {},
    schedules: localDb.schedules || {},
  };
}

export function loadLocalDB(): AppDB {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalizeDB(JSON.parse(raw));
  } catch {
    // ignore
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(defaultData));
  return normalizeDB(JSON.parse(JSON.stringify(defaultData)));
}

export function saveLocalDB(db: AppDB): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // ignore
  }
}

export function loadSession(): SessionData | null {
  try {
    const r = localStorage.getItem(SESSION_KEY);
    return r ? (JSON.parse(r) as SessionData) : null;
  } catch {
    return null;
  }
}

export function saveSession(s: SessionData | null): void {
  try {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

export async function cloudRequest<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T | null> {
  if (!CLOUD_BASE) return null;
  const opts: RequestInit = { method, headers: { 'Content-Type': 'application/json' } };
  if (body !== undefined) opts.body = JSON.stringify(body);
  const res = await fetch(`${CLOUD_BASE}/taahadu${path}.json`, opts);
  if (!res.ok) throw new Error('Network error');
  return (await res.json()) as T;
}

export async function fetchRemoteDB(fallbackDb: AppDB): Promise<{ db: AppDB; snapshot: string } | null> {
  if (!CLOUD_BASE) return null;
  const remote = await cloudRequest('', 'GET');
  if (remote === null) {
    await cloudRequest('', 'PUT', toCloudFormat(fallbackDb));
    return { db: fallbackDb, snapshot: JSON.stringify(fallbackDb) };
  }
  const normalized = normalizeDB(remote);
  return { db: normalized, snapshot: JSON.stringify(normalized) };
}

export function cloudSaveGroup(g: Group) {
  const supsMap: Record<string, unknown> = {};
  (g.supervisors || []).forEach((s) => {
    supsMap[s.id] = s;
  });
  return cloudRequest(`/groups/${g.id}`, 'PUT', { ...g, supervisors: supsMap });
}

export async function cloudDeleteGroup(gId: string, delM: string[], delP: string[]) {
  await cloudRequest(`/groups/${gId}`, 'DELETE');
  if (delM.length) {
    const p: Record<string, null> = {};
    delM.forEach((id) => (p[id] = null));
    await cloudRequest('/members', 'PATCH', p);
  }
  if (delP.length) {
    const p: Record<string, null> = {};
    delP.forEach((id) => (p[id] = null));
    await cloudRequest('/partnerships', 'PATCH', p);
  }
}

export function cloudSaveMember(m: Member) {
  return cloudRequest(`/members/${m.id}`, 'PUT', m);
}

export async function cloudSaveBulkMembersAndPartners(newM: Member[], newP: Partnership[]) {
  if (newM.length) {
    const p: Record<string, Member> = {};
    newM.forEach((m) => (p[m.id] = m));
    await cloudRequest('/members', 'PATCH', p);
  }
  if (newP.length) {
    const p: Record<string, Partnership> = {};
    newP.forEach((x) => (p[x.id] = x));
    await cloudRequest('/partnerships', 'PATCH', p);
  }
}

export async function cloudDeleteMember(mId: string, updP: Partnership[], delP: string[]) {
  await cloudRequest(`/members/${mId}`, 'DELETE');
  for (const p of updP) await cloudRequest(`/partnerships/${p.id}`, 'PUT', p);
  for (const pid of delP) await cloudRequest(`/partnerships/${pid}`, 'DELETE');
}

export function cloudSavePartnership(p: Partnership) {
  return cloudRequest(`/partnerships/${p.id}`, 'PUT', p);
}

export function cloudDeletePartnership(pId: string) {
  return cloudRequest(`/partnerships/${pId}`, 'DELETE');
}

export function cloudSetAttendance(date: string, type: 'listening' | 'recitation', mId: string, status: string | null) {
  return status
    ? cloudRequest(`/attendance/${date}/${type}/${mId}`, 'PUT', status)
    : cloudRequest(`/attendance/${date}/${type}/${mId}`, 'DELETE');
}

export function cloudPatchAttendance(
  date: string,
  type: 'listening' | 'recitation',
  patch: Record<string, string | null>
) {
  return cloudRequest(`/attendance/${date}/${type}`, 'PATCH', patch);
}

export function cloudSaveHead(headSupervisor: AppDB['headSupervisor']) {
  return cloudRequest('/headSupervisor', 'PUT', headSupervisor);
}

export function cloudSaveSchedulesPassword(pw: string) {
  return cloudRequest('/schedulesPassword', 'PUT', pw || '123');
}

export function cloudSaveGroupSchedule(groupId: string, entry: GroupSchedulesEntry) {
  return cloudRequest(`/schedules/${encodeURIComponent(groupId)}`, 'PUT', entry);
}
