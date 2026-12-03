export interface Paginacao {
  page: number;
  limit: number;
}

export interface Pagina<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export function paginar<T>(data: T[], total: number, p: Paginacao): Pagina<T> {
  return { data, meta: { page: p.page, limit: p.limit, total, totalPages: Math.ceil(total / p.limit) } };
}

export function skipTake(p: Paginacao) {
  return { skip: (p.page - 1) * p.limit, take: p.limit };
}
