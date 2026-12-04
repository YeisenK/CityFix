import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { E2E_DATABASE_URL } from '../playwright.config';

/**
 * Prepara la BD de E2E sin borrar nada: aplica migraciones sobre una BD existente y corre el seed,
 * que solo inserta lo que falte (admin, operador, categorías). Cada test usa datos con sufijo único,
 * así que no necesita una BD vacía y se puede correr las veces que sea.
 */
export default function globalSetup() {
  const cwd = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../backend');
  const env = { ...process.env, DATABASE_URL: E2E_DATABASE_URL };
  execSync('npx prisma migrate deploy', { cwd, env, stdio: 'pipe' });
  execSync('npx tsx prisma/seed.ts', { cwd, env, stdio: 'pipe' });
}
