import db from "../db.js";

export function audit(action, entityType) {
  return (req, res, next) => {
    const orig = res.json.bind(res);
    res.json = (body) => {
      if (res.statusCode < 400 && req.user) {
        db.prepare(
          "INSERT INTO audit (user_id, action, entity_type, entity_id, meta, ip) VALUES (?,?,?,?,?,?)"
        ).run(
          req.user.sub,
          action,
          entityType,
          req.params.id || req.params.assetId || null,
          JSON.stringify({ method: req.method, path: req.path }),
          req.ip
        );
      }
      return orig(body);
    };
    next();
  };
}
