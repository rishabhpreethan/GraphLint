// Stateless mode: no database. Export a proxy that throws on access to prevent accidental usage.
export const prisma: any = new Proxy(
  {},
  {
    get() {
      throw new Error('Database is removed in stateless mode. Use runtime-only analysis APIs.')
    },
  }
)
