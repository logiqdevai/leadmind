import type { Prisma } from '@/generated/prisma';

/** Days to wait after a manual reply before nudging that the contact has gone quiet. */
export const FOLLOW_UP_DEFAULT_DELAY_DAYS = 3;

/**
 * Reminders a member may see: everything that isn't private, plus their own private ones.
 * Without a viewer (system callers such as workers) nothing is filtered.
 */
export const reminderVisibleTo = (viewer_uuid?: string): Prisma.ReminderWhereInput =>
    viewer_uuid ? { OR: [{ is_private: false }, { created_by_user_uuid: viewer_uuid }] } : {};
