export class AppError extends Error {
  constructor(message, { status = 400, code = "ERROR", name } = {}) {
    super(message);
    this.name = name || this.constructor.name;
    this.status = status;
    this.code = code;
  }
}

export class S3Error extends AppError {
  constructor(message, { status = 502, code = "S3_ERROR", name } = {}) {
    super(message, { status, code, name: name || "S3Error" });
  }
}

export class S3NotFoundError extends S3Error {
  constructor(message = "S3 object not found") {
    super(message, { status: 404, code: "S3_NOT_FOUND", name: "S3NotFoundError" });
  }
}

export class S3TransientError extends S3Error {
  constructor(message = "S3 transient error", { code = "S3_TRANSIENT" } = {}) {
    super(message, { status: 503, code, name: "S3TransientError" });
  }
}

export function toErrorBody(e) {
  return {
    code: e.code || "ERROR",
    message: e.message || "Internal error",
  };
}
