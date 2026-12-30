/**
 * A small in-memory stand-in for the Supabase query builder, enough for the
 * repositories: select/insert/update with eq, in, not in, gte, order, limit,
 * single and maybeSingle, plus the unique indexes the schema relies on.
 */
type Row = Record<string, unknown>;

const LIVE_SESSION = ['open', 'ordered'];
const ACTIVE_TICKET = ['sent', 'in_progress', 'ready'];

const DEFAULTS: Record<string, () => Row> = {
  table_sessions: () => ({ order_note: '', ticket_id: null, closed_at: null, preferences: {}, cart: [] }),
  tickets: () => ({ source: 'staff', session_id: null, order_code: null, order_note: '', served_at: null, closed_at: null }),
  feedback: () => ({ comment: '' }),
  service_requests: () => ({ note: '', status: 'open' }),
  assistant_messages: () => ({ intent: null, recommended: [] }),
  loyalty_members: () => ({ points: 0, visits: 0, name: '' }),
};

/** Returns a 23505 error when a row would break one of the schema's unique indexes. */
function uniqueViolation(table: string, all: Row[], row: Row, self?: Row): boolean {
  const rows = all.filter((r) => r !== self);
  if (table === 'table_sessions' && LIVE_SESSION.includes(String(row.status))) {
    return rows.some((r) => r !== row && r.table_number === row.table_number && LIVE_SESSION.includes(String(r.status)));
  }
  if (table === 'tickets' && ACTIVE_TICKET.includes(String(row.status))) {
    return rows.some((r) => r !== row && r.table_number === row.table_number && ACTIVE_TICKET.includes(String(r.status)));
  }
  if (table === 'feedback') return rows.some((r) => r !== row && r.ticket_id === row.ticket_id);
  if (table === 'loyalty_links') return rows.some((r) => r !== row && r.ticket_id === row.ticket_id);
  if (table === 'loyalty_members') return rows.some((r) => r !== row && r.phone === row.phone);
  return false;
}

export function createMemorySupabase(seed: Record<string, Row[]>) {
  let n = 1;
  const uuid = () => `00000000-0000-4000-a000-${String(n++).padStart(12, '0')}`;
  // An hour ago, so rows always fall inside reports such as "the last 7 days"
  let clock = Date.now() - 3_600_000;
  const now = () => new Date((clock += 1000)).toISOString();
  const tables: Record<string, Row[]> = {
    tickets: [],
    ticket_items: [],
    ticket_events: [],
    table_sessions: [],
    assistant_messages: [],
    feedback: [],
    service_requests: [],
    loyalty_members: [],
    loyalty_links: [],
    ...Object.fromEntries(Object.entries(seed).map(([k, v]) => [k, v.map((r) => ({ ...r }))])),
  };

  class Query {
    private op: 'select' | 'insert' | 'update' | 'delete' = 'select';
    private filters: Array<(r: Row) => boolean> = [];
    private payload: Row[] | Row | null = null;
    private orders: Array<{ col: string; asc: boolean }> = [];
    private limitN: number | null = null;
    private mode: 'single' | 'maybe' | null = null;
    private wantRows = false;

    constructor(private readonly name: string) {}

    select() {
      if (this.op === 'select') return this;
      this.wantRows = true;
      return this;
    }
    insert(rows: Row[] | Row) {
      this.op = 'insert';
      this.payload = Array.isArray(rows) ? rows : [rows];
      return this;
    }
    update(patch: Row) {
      this.op = 'update';
      this.payload = patch;
      return this;
    }
    delete() {
      this.op = 'delete';
      return this;
    }
    eq(col: string, val: unknown) {
      this.filters.push((r) => r[col] === val);
      return this;
    }
    in(col: string, vals: unknown[]) {
      this.filters.push((r) => vals.includes(r[col]));
      return this;
    }
    gte(col: string, val: string) {
      this.filters.push((r) => String(r[col]) >= val);
      return this;
    }
    not(col: string, operator: string, val: string) {
      if (operator === 'in') {
        const list = val.replace(/[()]/g, '').split(',').map((s) => s.trim());
        this.filters.push((r) => !list.includes(String(r[col])));
      }
      return this;
    }
    order(col: string, opts: { ascending?: boolean } = {}) {
      this.orders.push({ col, asc: opts.ascending !== false });
      return this;
    }
    limit(k: number) {
      this.limitN = k;
      return this;
    }
    single() {
      this.mode = 'single';
      return this.run();
    }
    maybeSingle() {
      this.mode = 'maybe';
      return this.run();
    }
    then<A = unknown, B = never>(ok?: ((v: unknown) => A | PromiseLike<A>) | null, bad?: ((e: unknown) => B | PromiseLike<B>) | null) {
      return this.run().then(ok, bad);
    }

    private async run(): Promise<{ data: unknown; error: { message: string; code?: string } | null }> {
      const rows = (tables[this.name] ??= []);
      const match = (r: Row) => this.filters.every((f) => f(r));

      if (this.op === 'insert') {
        const out: Row[] = [];
        for (const raw of this.payload as Row[]) {
          const t = now();
          const row: Row = { id: uuid(), created_at: t, updated_at: t, ...(DEFAULTS[this.name]?.() ?? {}), ...raw };
          if (uniqueViolation(this.name, rows, row)) return { data: null, error: { message: 'duplicate key value', code: '23505' } };
          rows.push(row);
          out.push(structuredClone(row));
        }
        return { data: this.mode ? out[0] : out, error: null };
      }

      if (this.op === 'update') {
        const out: Row[] = [];
        for (const row of rows.filter(match)) {
          const next = { ...row, ...(this.payload as Row), updated_at: now() };
          if (uniqueViolation(this.name, rows, next, row)) return { data: null, error: { message: 'duplicate key value', code: '23505' } };
          Object.assign(row, next);
          out.push(structuredClone(row));
        }
        if (this.mode === 'single') return out.length ? { data: out[0], error: null } : { data: null, error: { message: 'JSON object requested, 0 rows returned' } };
        return { data: this.wantRows ? out : null, error: null };
      }

      if (this.op === 'delete') {
        tables[this.name] = rows.filter((r) => !match(r));
        return { data: null, error: null };
      }

      let found = rows.filter(match).map((r) => structuredClone(r));
      for (const { col, asc } of [...this.orders].reverse()) {
        const cmp = (x: unknown, y: unknown) =>
          typeof x === 'number' && typeof y === 'number' ? x - y : String(x) < String(y) ? -1 : String(x) > String(y) ? 1 : 0;
        found.sort((a, b) => cmp(a[col], b[col]) * (asc ? 1 : -1));
      }
      if (this.limitN !== null) found = found.slice(0, this.limitN);
      if (this.mode === 'single') return found.length ? { data: found[0], error: null } : { data: null, error: { message: 'Not found' } };
      if (this.mode === 'maybe') return { data: found[0] ?? null, error: null };
      return { data: found, error: null };
    }
  }

  return { tables, from: (name: string) => new Query(name) };
}
