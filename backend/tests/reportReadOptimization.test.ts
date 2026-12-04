import { beforeAll, describe, expect, it } from 'vitest';
import type { Prisma } from '@prisma/client';
import { prisma } from '../src/lib/prisma';
import { reportInclude, reportRepo } from '../src/repositories/report.repo';
import { resetDb } from './helpers';

describe('optimized report reads preserve the original query results', () => {
  let categoryId: string, otherCategoryId: string, authorId: string, operatorId: string;
  beforeAll(async () => {
    await resetDb();
    const author = await prisma.user.create({ data: { name: 'Autor', email: 'read@test.invalid', passwordHash: 'unused' } });
    const operator = await prisma.user.create({ data: { name: 'Operador', email: 'op@test.invalid', passwordHash: 'unused', role: 'OPERATOR' } });
    const category = await prisma.category.create({ data: { name: 'Bache' } });
    const other = await prisma.category.create({ data: { name: 'Agua' } });
    authorId = author.id; operatorId = operator.id; categoryId = category.id; otherCategoryId = other.id;
    for (let i = 0; i < 4; i++) {
      const report = await prisma.report.create({ data: {
        title: i === 0 ? 'BACHE visible' : `Incidente ${i}`, description: i === 1 ? 'Bache en descripción' : 'Otra descripción',
        authorId, categoryId: i === 3 ? otherCategoryId : categoryId,
        status: i === 2 ? 'ASSIGNED' : i === 3 ? 'RESOLVED' : 'OPEN', assigneeId: i === 2 ? operatorId : null,
        latitude: i === 3 ? null : 17, longitude: i === 3 ? null : -96,
        createdAt: new Date(Date.UTC(2026, 0, i + 1)), updatedAt: new Date(Date.UTC(2026, 1, i + 1)),
      } });
      for (let n = 0; n < i; n++) await prisma.comment.create({ data: { reportId: report.id, authorId, content: `Comentario ${n}` } });
    }
  });

  const legacy = async (where: Prisma.ReportWhereInput, orderBy: Prisma.ReportOrderByWithRelationInput | Prisma.ReportOrderByWithRelationInput[], skip: number, take: number) => {
    const [rows, total] = await prisma.$transaction([
      prisma.report.findMany({ where, orderBy, skip, take, include: reportInclude }), prisma.report.count({ where }),
    ]);
    return { rows, total };
  };

  it.each(['first', 'second', 'past-end', 'no-match', 'title-case', 'description', 'status', 'category', 'author', 'assignee', 'unassigned', 'updated'])('%s: same rows, relations, comment counts and total', async (kind) => {
    const where: Prisma.ReportWhereInput = kind === 'no-match' ? { title: 'does-not-exist' }
      : kind === 'title-case' ? { title: { contains: 'bache', mode: 'insensitive' } }
      : kind === 'description' ? { description: { contains: 'BACHE', mode: 'insensitive' } }
      : kind === 'status' ? { status: 'ASSIGNED' } : kind === 'category' ? { categoryId: otherCategoryId }
      : kind === 'author' ? { authorId } : kind === 'assignee' ? { assigneeId: operatorId }
      : kind === 'unassigned' ? { assigneeId: null } : {};
    const orderBy: Prisma.ReportOrderByWithRelationInput = kind === 'updated' ? { updatedAt: 'asc' } : { createdAt: 'desc' };
    const skip = kind === 'second' ? 2 : kind === 'past-end' ? 100 : 0;
    expect(await reportRepo.list(where, orderBy, skip, 2)).toEqual(await legacy(where, orderBy, skip, 2));
  });

  it('returns zero for reports with no comments and exposes only safe related user fields', async () => {
    const { rows } = await reportRepo.list({ title: 'BACHE visible' }, { createdAt: 'desc' }, 0, 20);
    expect(rows[0]._count.comments).toBe(0);
    expect(Object.keys(rows[0].author).sort()).toEqual(['id', 'name']);
  });

  it('map preserves geography filtering, status/date priority, 1000 cap and comment counts', async () => {
    await prisma.report.createMany({ data: Array.from({ length: 1005 }, (_, i) => ({
      title: `Mapa ${i}`, description: 'Reporte adicional', authorId, categoryId, latitude: 17, longitude: -96,
      createdAt: new Date(Date.UTC(2026, 2, 1) + i * 1000), updatedAt: new Date(Date.UTC(2026, 2, 1) + i * 1000),
    })) });
    const where: Prisma.ReportWhereInput = { latitude: { not: null }, longitude: { not: null } };
    const rows = await reportRepo.listForMap(where, 1000);
    const expected = await legacy(where, [{ status: 'asc' }, { createdAt: 'desc' }], 0, 1000);
    expect(rows).toHaveLength(1000);
    expect(rows).toEqual(expected.rows);
    const filtered = { ...where, assigneeId: operatorId };
    expect(await reportRepo.listForMap(filtered, 1000)).toEqual((await legacy(filtered, [{ status: 'asc' }, { createdAt: 'desc' }], 0, 1000)).rows);
    expect(await reportRepo.listForMap({ title: 'missing' }, 1000)).toEqual([]);
  });
});
