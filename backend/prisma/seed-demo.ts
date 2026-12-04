import 'dotenv/config';
// Datos de demostración en Oaxaca de Juárez. Se puede correr varias veces sin duplicar (clientId fijo).
// Requiere antes `seed.ts` (categorías, admin y operador). NO usar en producción: contraseñas conocidas.
import { PrismaClient, type ReportStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';
import municipalities from '../src/data/municipios.json';

const prisma = new PrismaClient();
const PASSWORD = 'Demo1234!';
const DAY = 86_400_000;

const citizens = ['María López', 'Juan Pérez', 'Ana Martínez', 'Carlos Ruiz', 'Lucía Hernández'];
const operators = ['Pedro Santiago', 'Rosa Jiménez'];

const places: [string, number, number][] = [
  ['el Zócalo', 17.0606, -96.7253],
  ['Santo Domingo', 17.0657, -96.7233],
  ['el Parque El Llano', 17.0693, -96.7197],
  ['el Mercado 20 de Noviembre', 17.0588, -96.7266],
  ['la Central de Abasto', 17.0562, -96.7393],
  ['el Cerro del Fortín', 17.0702, -96.7312],
  ['la colonia Reforma', 17.0782, -96.7178],
  ['Xochimilco', 17.0719, -96.7245],
  ['Jalatlaco', 17.0652, -96.7167],
  ['Ciudad Universitaria', 17.0467, -96.7106],
  ['la avenida Símbolos Patrios', 17.0418, -96.7224],
  ['el barrio de Trinidad de las Huertas', 17.0525, -96.7189],
  // centros de municipios vecinos, tomados de los datos de límites
  ...(['Santa Lucía del Camino', 'Santa Cruz Xoxocotlán', 'San Antonio de la Cal', 'Santa María Atzompa', 'Santa María del Tule']
    .map((name): [string, number, number] => {
      const [lat, lng] = municipalities.features.find((f) => f.properties.name === name)!.properties.center;
      return [name, lat, lng];
    })),
];

const problems: Record<string, [string, string][]> = {
  Bache: [
    ['Bache profundo', 'Un bache de buen tamaño obliga a los autos a invadir el carril contrario.'],
    ['Pavimento hundido', 'El asfalto se hundió y se acumula agua cada vez que llueve.'],
  ],
  Alumbrado: [
    ['Luminaria apagada', 'La lámpara lleva varias noches sin encender y la calle queda a oscuras.'],
    ['Poste dañado', 'El poste de luz está inclinado y tiene cables expuestos.'],
  ],
  Basura: [
    ['Basura acumulada', 'Hay bolsas amontonadas en la esquina desde hace días y ya hay mal olor.'],
    ['Contenedor desbordado', 'El contenedor está lleno y la basura se riega por la banqueta.'],
  ],
  'Agua / Drenaje': [
    ['Fuga de agua', 'Brota agua limpia del pavimento de forma constante.'],
    ['Coladera sin tapa', 'La coladera quedó abierta y es un peligro para peatones y ciclistas.'],
  ],
  'Señalización': [
    ['Semáforo descompuesto', 'El semáforo parpadea en amarillo y los cruces son riesgosos.'],
    ['Señal caída', 'La señal de alto está tirada y nadie se detiene en el cruce.'],
  ],
  Otro: [
    ['Árbol caído', 'Una rama grande bloquea parte de la banqueta.'],
    ['Banqueta rota', 'La banqueta está levantada por raíces y no pasa una silla de ruedas.'],
  ],
};

const STATUSES: ReportStatus[] = [
  'OPEN', 'OPEN', 'OPEN', 'ASSIGNED', 'ASSIGNED', 'IN_PROGRESS', 'IN_PROGRESS', 'RESOLVED', 'RESOLVED', 'RESOLVED', 'REJECTED',
];
const comments = [
  'Yo también lo vi hoy en la mañana.',
  'Lleva así más de una semana.',
  'Pasa mucha gente por aquí, urge atenderlo.',
  'Gracias por reportarlo.',
];

// pseudoaleatorio con semilla fija: la demo sale igual en cualquier máquina
let seed = 42;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)];

async function user(name: string, role: 'CITIZEN' | 'OPERATOR', passwordHash: string) {
  const email = `${name.split(' ')[0].normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()}@demo.cityfix.local`;
  return prisma.user.upsert({ where: { email }, update: {}, create: { name, email, passwordHash, role } });
}

async function main() {
  // crea cuentas con contraseña conocida: en producción solo si se pide expresamente
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
    throw new Error('Datos de demostración bloqueados en producción. Para una demo: ALLOW_DEMO_SEED=true');
  }
  const passwordHash = await bcrypt.hash(PASSWORD, 12);
  const people = await Promise.all(citizens.map((n) => user(n, 'CITIZEN', passwordHash)));
  const staff = await Promise.all(operators.map((n) => user(n, 'OPERATOR', passwordHash)));
  const seedOperator = await prisma.user.findFirst({ where: { email: 'operador@cityfix.local' } });
  if (seedOperator) staff.push(seedOperator);
  const admin = await prisma.user.findFirstOrThrow({ where: { role: 'ADMIN' } });
  const categories = await prisma.category.findMany({ where: { name: { in: Object.keys(problems) } } });
  if (!categories.length) throw new Error('Corre primero `npm run db:seed`');

  let created = 0;
  for (let i = 0; i < 80; i++) {
    const clientId = `de300000-0000-4000-8000-${String(i).padStart(12, '0')}`;
    // todos los valores se sortean antes de saltar, para que la secuencia no dependa de lo ya insertado
    const category = pick(categories);
    const [title, description] = pick(problems[category.name]);
    const [place, lat, lng] = pick(places);
    const author = pick(people);
    const status = pick(STATUSES);
    const operator = pick(staff);
    const assigned = status !== 'OPEN'; // un reporte abierto no tiene responsable
    const latitude = lat + (random() - 0.5) * 0.004;
    const longitude = lng + (random() - 0.5) * 0.004;
    const createdAt = new Date(Date.now() - random() * 60 * DAY);
    const commentCount = Math.floor(random() * 3);
    const texts = Array.from({ length: commentCount }, () => [pick(comments), pick(people).id] as const);

    if (await prisma.report.findFirst({ where: { clientId } })) continue;

    const later = (fraction: number) => new Date(createdAt.getTime() + (Date.now() - createdAt.getTime()) * fraction);
    const history: { from: ReportStatus | null; to: ReportStatus; changedBy: string; createdAt: Date }[] = [
      { from: null, to: 'OPEN', changedBy: author.id, createdAt },
    ];
    if (assigned) history.push({ from: 'OPEN', to: 'ASSIGNED', changedBy: admin.id, createdAt: later(0.2) });
    if (status === 'IN_PROGRESS' || status === 'RESOLVED') {
      history.push({ from: 'ASSIGNED', to: 'IN_PROGRESS', changedBy: operator.id, createdAt: later(0.4) });
    }
    if (status === 'RESOLVED') history.push({ from: 'IN_PROGRESS', to: 'RESOLVED', changedBy: operator.id, createdAt: later(0.7) });
    if (status === 'REJECTED') history.push({ from: 'ASSIGNED', to: 'REJECTED', changedBy: operator.id, createdAt: later(0.4) });

    await prisma.report.create({
      data: {
        clientId,
        title: `${title} cerca ${place.startsWith('el ') ? `del ${place.slice(3)}` : `de ${place}`}`,
        description,
        latitude,
        longitude,
        status,
        createdAt,
        updatedAt: history[history.length - 1].createdAt,
        authorId: author.id,
        categoryId: category.id,
        assigneeId: assigned ? operator.id : null,
        history: { create: history },
        assignments: assigned
          ? { create: { toId: operator.id, changedById: admin.id, reason: 'MANUAL', createdAt: later(0.2) } }
          : undefined,
        comments: { create: texts.map(([content, authorId], n) => ({ content, authorId, createdAt: later(0.5 + n * 0.1) })) },
      },
    });
    created++;
  }
  console.log(`Demo lista: ${created} reportes nuevos. Contraseña de las cuentas @demo.cityfix.local: ${PASSWORD}`);
  console.log(`Ciudadanos: ${people.map((p) => p.email).join(', ')}`);
}

main().finally(() => prisma.$disconnect());
