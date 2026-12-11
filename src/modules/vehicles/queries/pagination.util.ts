import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '../../../common/constants';

/**
 * Input de paginación tal como llega del controller. En runtime los query
 * params son strings (`?page=abc`), aunque el tipo declarado sea number: la
 * sanitización debe tolerar ambos para no producir NaN → 500 en Prisma.
 */
export interface PaginationInput {
  page?: number | string;
  limit?: number | string;
}

export interface SanitizedPagination {
  page: number;
  limit: number;
  skip: number;
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Normaliza page/limit:
 * - page >= 1 (default 1)
 * - 1 <= limit <= MAX_PAGE_SIZE (default DEFAULT_PAGE_SIZE)
 * - valores no finitos (`abc`, NaN, Infinity) caen al default
 * - fracciones se truncan (`Math.trunc`)
 */
export function sanitizePagination(
  input: PaginationInput = {},
): SanitizedPagination {
  const rawPage = toFiniteNumber(input.page);
  const rawLimit = toFiniteNumber(input.limit);

  const page = rawPage === null ? 1 : Math.max(1, Math.trunc(rawPage));
  const limit =
    rawLimit === null
      ? DEFAULT_PAGE_SIZE
      : Math.min(Math.max(1, Math.trunc(rawLimit)), MAX_PAGE_SIZE);

  return { page, limit, skip: (page - 1) * limit };
}

export interface PageMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export function buildPageMeta(
  total: number,
  page: number,
  limit: number,
): PageMeta {
  return { total, page, limit, totalPages: Math.ceil(total / limit) };
}
