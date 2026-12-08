import { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { z } from 'zod';

/** Throw from any handler or helper; `route()` turns it into a JSON error response. */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown
  ) {
    super(message);
  }
}

export const unauthorized = () => new HttpError(401, 'Please sign in.');
export const forbidden = () => new HttpError(403, 'You do not have permission to do this.');
export const notFound = (what = 'Record') => new HttpError(404, `${what} not found.`);

/** Response envelope used by every API route: `{ ok: true, data }` or `{ ok: false, error, details? }`. */
export function ok<T>(data: T, status = 200) {
  return NextResponse.json({ ok: true, data }, { status });
}

function errorResponse(status: number, error: string, details?: unknown) {
  return NextResponse.json({ ok: false, error, ...(details ? { details } : {}) }, { status });
}

export function toErrorResponse(error: unknown) {
  if (error instanceof HttpError) return errorResponse(error.status, error.message, error.details);
  if (error instanceof z.ZodError) {
    return errorResponse(400, 'Some fields are invalid.', z.flattenError(error).fieldErrors);
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') return errorResponse(409, 'A record with these details already exists.');
    if (error.code === 'P2025') return errorResponse(404, 'Record not found.');
    if (error.code === 'P2003') return errorResponse(400, 'This refers to a record that does not exist.');
  }
  console.error('Unhandled API error:', error);
  const message =
    process.env.NODE_ENV === 'production' ? 'Something went wrong.' : String((error as Error)?.message || error);
  return errorResponse(500, message);
}

/** Wraps a route handler so thrown errors become consistent JSON responses. */
export function route<Ctx = unknown>(handler: (request: Request, ctx: Ctx) => Promise<Response>) {
  return async (request: Request, ctx: Ctx) => {
    try {
      return await handler(request, ctx);
    } catch (error) {
      return toErrorResponse(error);
    }
  };
}

export async function parseBody<S extends z.ZodType>(request: Request, schema: S): Promise<z.infer<S>> {
  const raw = await request.json().catch(() => {
    throw new HttpError(400, 'Request body must be JSON.');
  });
  return schema.parse(raw);
}

export function clientIp(request: Request): string | undefined {
  // The right-most entry is the one added by our own reverse proxy.
  const forwarded = request.headers.get('x-forwarded-for');
  return forwarded?.split(',').pop()?.trim() || request.headers.get('x-real-ip') || undefined;
}
