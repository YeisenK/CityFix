import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  for (const name of ['Bache', 'Alumbrado', 'Basura', 'Agua / Drenaje', 'Señalización', 'Otro']) {
    await prisma.category.upsert({ where: { name }, update: {}, create: { name } });
  }
  const email = process.env.ADMIN_EMAIL ?? 'admin@cityfix.local';
  const password = process.env.ADMIN_PASSWORD ?? 'Admin1234!';
  await prisma.user.upsert({
    where: { email },
    update: {},
    create: { name: 'Admin', email, passwordHash: await bcrypt.hash(password, 12), role: 'ADMIN' },
  });
  const opEmail = process.env.OPERATOR_EMAIL ?? 'operador@cityfix.local';
  const opPassword = process.env.OPERATOR_PASSWORD ?? 'Operador1234!';
  await prisma.user.upsert({
    where: { email: opEmail },
    update: {},
    create: { name: 'Operador', email: opEmail, passwordHash: await bcrypt.hash(opPassword, 12), role: 'OPERATOR' },
  });
  console.log(`Seed OK. Admin: ${email} · Operador: ${opEmail}`);
}
main().finally(() => prisma.$disconnect());
