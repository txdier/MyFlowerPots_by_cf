import { jsonResponse, errorResponse } from '../utils/response-utils';
import { isAdmin } from './admin';
import { getCareRemindersData } from './care-schedules';

type PotStatusCounts = {
  active: number;
  archived: number;
};

function emptyBootstrapData() {
  return {
    user: null,
    potStatusCounts: { active: 0, archived: 0 },
    unreadCount: 0,
    supportUnreadCount: 0,
    careReminders: []
  };
}

function toUserResponse(user: any, adminStatus: boolean) {
  return {
    id: user.id,
    userType: user.user_type,
    email: user.email,
    displayName: user.display_name,
    avatarUrl: user.avatar_url,
    emailVerified: user.email_verified === 1,
    isDisabled: user.is_disabled === 1,
    isAdmin: adminStatus,
    createdAt: user.created_at,
    lastLogin: user.last_login
  };
}

async function getCounters(env: any, userId: string, admin: boolean) {
  const queries = [
    env.DB.prepare(`
      SELECT COALESCE(status, 'active') as status, COUNT(*) as count
      FROM pots
      WHERE user_id = ?
        OR id IN (SELECT pot_id FROM pot_collaborators WHERE user_id = ?)
        OR id IN (SELECT pot_id FROM pot_viewers WHERE user_id = ?)
      GROUP BY COALESCE(status, 'active')
    `).bind(userId, userId, userId),
    env.DB.prepare("SELECT COUNT(*) as unread_count FROM messages WHERE user_id = ? AND status = 'unread'").bind(userId)
  ];
  if (admin) queries.push(env.DB.prepare('SELECT COUNT(*) as unread_count FROM support_emails WHERE read = 0'));

  const [pots, messages, support] = await env.DB.batch(queries);
  const potStatusCounts: PotStatusCounts = { active: 0, archived: 0 };
  for (const row of pots.results) {
    potStatusCounts[row.status === 'archived' ? 'archived' : 'active'] += Number(row.count);
  }
  return {
    potStatusCounts,
    unreadCount: Number(messages.results[0].unread_count),
    supportUnreadCount: Number(support?.results[0].unread_count ?? 0)
  };
}

export async function handleBootstrapRequest(
  request: Request,
  env: any,
  userId: string | null
): Promise<Response> {
  if (!userId) {
    return jsonResponse({
      success: true,
      ...emptyBootstrapData()
    });
  }

  try {
    const started = Date.now();
    const user = await env.DB
      .prepare(`
        SELECT
          id, user_type, email, display_name, avatar_url,
          email_verified, is_disabled, created_at, last_login
        FROM users
        WHERE id = ?
      `)
      .bind(userId)
      .first();

    if (!user) {
      return errorResponse('User not found', 404);
    }

    if (user.is_disabled === 1 || user.is_disabled === true) {
      return errorResponse('Account disabled', 403);
    }

    const timings = [`profile;dur=${Date.now() - started}`];
    const measure = async <T>(name: string, task: () => Promise<T>): Promise<T> => {
      const start = Date.now();
      const result = await task();
      timings.push(`${name};dur=${Date.now() - start}`);
      return result;
    };
    const adminStatus = await isAdmin(request, env, userId, user);
    // Preserve the full response for clients that have not opted into deferred reminders.
    const defer = new URL(request.url).searchParams.get('reminders') === 'defer';
    const [counters, careReminders] = await Promise.all([
      measure('counters', () => getCounters(env, userId, adminStatus)),
      defer ? undefined : measure('reminders', () => getCareRemindersData(env, userId))
    ]);

    return jsonResponse({
      success: true,
      user: toUserResponse(user, adminStatus),
      ...counters,
      ...(careReminders ? { careReminders, careReminderCount: careReminders.length } : {})
    }, 200, { 'Server-Timing': timings.join(', ') });
  } catch (error) {
    console.error('Bootstrap request error:', error);
    return errorResponse('Failed to load bootstrap data', 500);
  }
}
