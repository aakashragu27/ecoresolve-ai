// An error that carries its HTTP status and a machine-readable code.
// errorHandler turns it into { error: { code, message, details? } }.
export default class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
