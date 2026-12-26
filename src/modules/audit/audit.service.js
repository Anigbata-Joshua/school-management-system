import { prisma } from '../../config/db.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';

export function createAuditService(db = prisma) {
  async function writeLog(
    { actorId, action, entityType, entityId, beforeJson = null, afterJson = null, reason = null, approvedById = null },
    tx = db,
  ) {
    return tx.auditLog.create({
      data: {
        actorId,
        action,
        entityType,
        entityId,
        beforeJson,
        afterJson,
        reason,
        approvedById,
      },
    });
  }

  async function list(query = {}) {
    const paging = parsePagination(query, {
      allowedSortFields: ['createdAt', 'action', 'entityType'],
      defaultSort: 'createdAt',
      defaultOrder: 'desc',
    });

    const where = {
      ...(query.actorId ? { actorId: query.actorId } : {}),
      ...(query.action ? { action: query.action } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.entityId ? { entityId: query.entityId } : {}),
    };

    const [rows, total] = await Promise.all([
      db.auditLog.findMany({
        where,
        skip: paging.skip,
        take: paging.take,
        orderBy: paging.orderBy,
      }),
      db.auditLog.count({ where }),
    ]);

    return {
      data: rows,
      meta: buildPaginationMeta({ page: paging.page, limit: paging.limit, total }),
    };
  }

  return { writeLog, list };
}

export const auditService = createAuditService();
