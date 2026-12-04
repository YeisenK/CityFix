import type { Prisma } from '@prisma/client';
import type {
  AssignmentHistoryDto, AssignReportDto, MapReportsQuery, CreateReportDto, ListReportsQuery, ReportDto, Role, StatusHistoryDto, UpdateReportDto, UpdateStatusDto,
} from '@cityfix/shared';
import { MAP_REPORTS_LIMIT } from '@cityfix/shared';
import { AppError } from '../lib/AppError';
import { imageUrlFor, removeUpload } from '../lib/files';
import { paginate } from '../lib/pagination';
import { categoryRepo } from '../repositories/category.repo';
import { reportRepo, type ReportRow } from '../repositories/report.repo';
import { userRepo } from '../repositories/user.repo';

type Actor = { id: string; role: Role };

export const toReportDto = (r: ReportRow): ReportDto => ({
  id: r.id, title: r.title, description: r.description, imageUrl: r.imageUrl,
  latitude: r.latitude, longitude: r.longitude, status: r.status,
  category: r.category, author: r.author, assignee: r.assignee, commentsCount: r._count.comments,
  createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString(),
});

async function getOrThrow(id: string) {
  const r = await reportRepo.findById(id);
  if (!r) throw AppError.notFound('Reporte no encontrado');
  return r;
}

function assertCanModify(report: ReportRow, actor: Actor) {
  if (actor.role !== 'ADMIN' && report.author.id !== actor.id) throw AppError.forbidden('No es tu reporte');
}

function buildWhere(q: MapReportsQuery): Prisma.ReportWhereInput {
  return {
    status: q.status, categoryId: q.categoryId, authorId: q.authorId,
    ...(q.assigneeId && { assigneeId: q.assigneeId === 'none' ? null : q.assigneeId }),
    ...(q.q && {
      OR: [
        { title: { contains: q.q, mode: 'insensitive' } },
        { description: { contains: q.q, mode: 'insensitive' } },
      ],
    }),
  };
}

export const reportService = {
  async list(q: ListReportsQuery) {
    const where = buildWhere(q);
    const { rows, total } = await reportRepo.list(where, { [q.sortBy]: q.order }, (q.page - 1) * q.limit, q.limit);
    return paginate(rows.map(toReportDto), total, q.page, q.limit);
  },

  /** Reportes con ubicación para el mapa. Si se supera el límite, se conservan los abiertos (orden del enum). */
  async map(q: MapReportsQuery) {
    const where = { ...buildWhere(q), latitude: { not: null }, longitude: { not: null } };
    const rows = await reportRepo.listForMap(where, MAP_REPORTS_LIMIT);
    return rows.map(toReportDto);
  },

  async get(id: string) { return toReportDto(await getOrThrow(id)); },

  async create(dto: CreateReportDto, authorId: string, filename?: string) {
    // reintento de un envío que ya llegó: se devuelve el original y se descarta la foto repetida
    const existing = dto.clientId ? await reportRepo.findByClientId(authorId, dto.clientId) : null;
    if (existing) {
      if (filename) await removeUpload(imageUrlFor(filename));
      return toReportDto(existing);
    }
    if (!(await categoryRepo.findById(dto.categoryId))) throw AppError.badRequest('La categoría no existe');
    const created = await reportRepo.create({
      ...dto, authorId, imageUrl: filename ? imageUrlFor(filename) : null,
    });
    return toReportDto(created);
  },

  async update(id: string, dto: UpdateReportDto, actor: Actor) {
    const report = await getOrThrow(id);
    assertCanModify(report, actor);
    if (actor.role !== 'ADMIN' && report.status !== 'OPEN') {
      throw AppError.forbidden('Solo puedes editar reportes abiertos');
    }
    if (dto.categoryId && !(await categoryRepo.findById(dto.categoryId))) {
      throw AppError.badRequest('La categoría no existe');
    }
    return toReportDto(await reportRepo.update(id, dto));
  },

  async changeStatus(id: string, dto: UpdateStatusDto, actor: Actor) {
    const report = await getOrThrow(id);
    // El operador solo gestiona los reportes que tiene asignados; el admin, todos.
    if (actor.role === 'OPERATOR' && report.assignee?.id !== actor.id) {
      throw AppError.forbidden('Este reporte no está asignado a ti');
    }
    if (report.status === dto.status) throw AppError.badRequest('El reporte ya tiene ese estado');
    if (dto.status === 'ASSIGNED' && !report.assignee) {
      throw AppError.badRequest('Asigna un responsable para marcarlo como asignado');
    }
    if (dto.status === 'OPEN' && report.assignee) {
      throw AppError.badRequest('Quita el responsable para reabrir el reporte');
    }
    return toReportDto(await reportRepo.changeStatus(id, report.status, dto.status, actor.id));
  },

  async assign(id: string, dto: AssignReportDto, actor: Actor) {
    const report = await getOrThrow(id);
    const current = report.assignee?.id ?? null;
    if (current === dto.assigneeId) return toReportDto(report); // sin cambio: no ensucia el historial
    if (dto.assigneeId) {
      const user = await userRepo.findById(dto.assigneeId);
      if (!user) throw AppError.badRequest('El usuario no existe');
      if (user.role === 'CITIZEN') throw AppError.badRequest('Solo se puede asignar a operadores o administradores');
    }
    return toReportDto(await reportRepo.assign(id, dto.assigneeId, actor.id));
  },

  async remove(id: string, actor: Actor) {
    const report = await getOrThrow(id);
    assertCanModify(report, actor);
    await reportRepo.delete(id);
    await removeUpload(report.imageUrl);
  },

  async assignments(id: string): Promise<AssignmentHistoryDto[]> {
    await getOrThrow(id);
    return (await reportRepo.assignments(id)).map((a) => ({
      id: a.id, from: a.from, to: a.to, changedBy: a.changedBy, reason: a.reason, createdAt: a.createdAt.toISOString(),
    }));
  },

  /** Lo ven el personal del municipio y el autor del reporte (la vista ciudadana muestra el seguimiento). */
  async history(id: string, actor: Actor): Promise<StatusHistoryDto[]> {
    const report = await getOrThrow(id);
    if (actor.role === 'CITIZEN' && report.author.id !== actor.id) {
      throw AppError.forbidden('Solo el autor puede ver el historial de este reporte');
    }
    return (await reportRepo.history(id)).map((h) => ({
      id: h.id, from: h.from, to: h.to, changedBy: h.user, createdAt: h.createdAt.toISOString(),
    }));
  },
};
