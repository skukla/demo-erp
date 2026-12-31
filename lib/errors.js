class HttpError extends Error {
  constructor (statusCode, code, message) {
    super(message)
    this.statusCode = statusCode
    this.code = code
  }
}

function badRequest (message) {
  return new HttpError(400, 'BAD_REQUEST', message)
}

function notFound (what) {
  return new HttpError(404, 'NOT_FOUND', `${what} was not found.`)
}

module.exports = { HttpError, badRequest, notFound }
