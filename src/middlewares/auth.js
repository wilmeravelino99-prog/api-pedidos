import jwt from 'jsonwebtoken';

// exige el header  Authorization: Bearer <token>
export const verificarToken = (req, res, next) => {
    const [tipo, token] = (req.headers.authorization ?? '').split(' ');
    if (tipo !== 'Bearer' || !token) {
        return res.status(401).json({ message: "token requerido" });
    }
    try {
        // verify comprueba la firma y la fecha de expiración
        req.usuario = jwt.verify(token, process.env.JWT_SECRET);
        next();
    } catch (error) {
        const expirado = error.name === 'TokenExpiredError';
        const mensaje = expirado
            ? "el token expiró, inicia sesión de nuevo"
            : "token inválido";
        return res.status(401).json({ message: mensaje });
    }
};

// limita una ruta a ciertos roles, por ejemplo: soloRoles('ADMINISTRADOR')
export const soloRoles = (...roles) => (req, res, next) => {
    if (!roles.includes(req.usuario?.rol)) {
        return res.status(403).json({ message: "no tienes permiso" });
    }
    next();
};