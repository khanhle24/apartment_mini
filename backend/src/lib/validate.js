import { badRequest } from './errors.js'

/**
 * Middleware kiểm tra dữ liệu bằng schema zod.
 * Dữ liệu hợp lệ được gán vào req.valid.body / req.valid.query / req.valid.params.
 */
export function validate(schemas) {
  return (req, _res, next) => {
    req.valid = req.valid || {}
    for (const part of ['body', 'query', 'params']) {
      if (!schemas[part]) continue
      const result = schemas[part].safeParse(req[part] ?? {})
      if (!result.success) {
        const fields = result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }))
        return next(badRequest('Dữ liệu không hợp lệ', fields))
      }
      req.valid[part] = result.data
    }
    next()
  }
}
