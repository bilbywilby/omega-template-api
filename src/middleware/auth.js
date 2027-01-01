import jwt from "jsonwebtoken";

function secret() { return process.env.JWT_SECRET || "dev-secret-change-me"; }
function issuer() { return process.env.JWT_ISSUER || "OmegaApi"; }
function audience() { return process.env.JWT_AUDIENCE || "OmegaClient"; }
function ttl() { return Number(process.env.JWT_TTL) || 604800; }

export function signToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email },
    secret(),
    { expiresIn: ttl(), issuer: issuer(), audience: audience() }
  );
}

export function requireAuth(req, res, next) {
  const hdr = req.headers.authorization || "";
  const token = hdr.startsWith("Bearer ") ? hdr.slice(7) : null;
  if (!token) return res.status(401).json({ code: "UNAUTHORIZED", message: "Missing token" });
  try {
    req.user = jwt.verify(token, secret(), { issuer: issuer(), audience: audience() });
    next();
  } catch {
    return res.status(401).json({ code: "UNAUTHORIZED", message: "Invalid token" });
  }
}
