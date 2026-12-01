const PROBLEM_BASE = 'https://bears.example/problems';

export abstract class AppError extends Error {
  abstract readonly status: number;
  abstract readonly type: string;
  abstract readonly title: string;

  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class NotFoundError extends AppError {
  readonly status = 404;
  readonly type = `${PROBLEM_BASE}/not-found`;
  readonly title = 'Resource not found';
}

export class UpstreamError extends AppError {
  readonly status = 502;
  readonly type = `${PROBLEM_BASE}/upstream`;
  readonly title = 'Upstream unavailable';
}

export class UpstreamTimeoutError extends AppError {
  readonly status = 504;
  readonly type = `${PROBLEM_BASE}/upstream-timeout`;
  readonly title = 'Upstream timeout';
}

export class DatabaseUnavailableError extends AppError {
  readonly status = 503;
  readonly type = `${PROBLEM_BASE}/database-unavailable`;
  readonly title = 'Database unavailable';
}

export class ConflictError extends AppError {
  readonly status = 409;
  readonly type = 'about:blank';
  readonly title = 'Conflict';
}

export class UnauthorizedError extends AppError {
  readonly status = 401;
  readonly type = 'about:blank';
  readonly title = 'Unauthorized';
}

export class ForbiddenError extends AppError {
  readonly status = 403;
  readonly type = 'about:blank';
  readonly title = 'Forbidden';
}

export class UnprocessableEntityError extends AppError {
  readonly status = 422;
  readonly type = `${PROBLEM_BASE}/idempotency-key-reused`;
  readonly title = 'Unprocessable Entity';
}
