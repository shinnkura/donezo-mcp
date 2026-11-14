import { vi } from 'vitest';

// supabase のクエリビルダーは thenable。全メソッドが自身を返し、await で result 解決。
export function chainMock(result: { data: any; error: any }) {
  const q: any = { calls: [] as Array<[string, any[]]> };
  const methods = [
    'select', 'eq', 'neq', 'gte', 'lte', 'ilike', 'contains', 'in', 'is', 'or',
    'order', 'limit', 'insert', 'update', 'maybeSingle', 'single',
  ];
  for (const m of methods) {
    q[m] = vi.fn((...args: any[]) => {
      q.calls.push([m, args]);
      return q;
    });
  }
  q.then = (resolve: any, reject: any) => Promise.resolve(result).then(resolve, reject);
  return q;
}

export function tableMock(tables: Record<string, any>) {
  return {
    from: vi.fn((table: string) => {
      const entry = tables[table];
      if (!entry) throw new Error(`unexpected from(${table})`);
      return typeof entry === 'function' ? entry(table) : entry;
    }),
  };
}
