import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { conmysql } from '../bd.js';

const JWT_SECRET = process.env.JWT_SECRET || 'cambia_este_secreto_en_produccion';
const JWT_EXPIRES = process.env.JWT_EXPIRES || '2h';

// un hash bcrypt empieza con $2a$, $2b$ o $2y$
const esHash = (clave) => /^\$2[aby]\$\d{2}\$/.test(clave);

// Middleware para proteger rutas verificando el JWT enviado en Authorization: Bearer <token>
export const verificarToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ message: "token requerido (formato: Bearer <token>)" });
    }

    const token = authHeader.split(' ')[1];

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.usuario = decoded;
        return next();
    } catch (error) {
        if (error.name === 'TokenExpiredError') {
            return res.status(401).json({ message: "el token ha expirado" });
        }
        return res.status(401).json({ message: "token inválido" });
    }
};

// Convierte las filas de "menus" (con los permisos del rol) en un árbol padre -> hijos.
// Se muestra el menú si el rol tiene rme_ver = 1; sus padres se agregan siempre.
const armarMenu = (filas) => {
    const porId = new Map(filas.map(f => [f.men_id, f]));
    const visibles = new Set();

    for (const f of filas) {
        if (!f.rme_ver) continue;
        let actual = f;
        while (actual && !visibles.has(actual.men_id)) {
            visibles.add(actual.men_id);
            actual = actual.men_padre ? porId.get(actual.men_padre) : null;
        }
    }

    const nodos = new Map();
    for (const f of filas) {
        if (!visibles.has(f.men_id)) continue;
        nodos.set(f.men_id, {
            men_id: f.men_id,
            men_nombre: f.men_nombre,
            men_url: f.men_url,
            men_icono: f.men_icono,
            permisos: {
                ver: !!f.rme_ver,
                crear: !!f.rme_crear,
                editar: !!f.rme_editar,
                eliminar: !!f.rme_eliminar
            },
            hijos: []
        });
    }

    const raiz = [];
    for (const f of filas) {
        const nodo = nodos.get(f.men_id);
        if (!nodo) continue;
        const padre = f.men_padre ? nodos.get(f.men_padre) : null;
        (padre ? padre.hijos : raiz).push(nodo);
    }
    return raiz;
};

//login (POST /api/login)
export const login = async (req, res) => {
    try {
        const { usuario, clave } = req.body ?? {};
        if (!usuario || !clave) {
            return res.status(400).json({ message: "usuario y clave son obligatorios" });
        }

        // usuario + su rol
        const [filas] = await conmysql.query(
            `select u.*, r.rol_nombre, r.rol_activo
             from usuarios u
             inner join roles r on r.rol_id = u.rol_id
             where u.usr_usuario = ?
             limit 1`,
            [usuario]
        );

        // mismo mensaje si falla el usuario o la clave (no revelar cuál es)
        const invalido = { message: "usuario o clave incorrectos" };
        if (filas.length === 0) {
            return res.status(401).json(invalido);
        }
        const u = filas[0];
        const guardada = String(u.usr_clave ?? '');

        // clave con hash bcrypt, o texto plano (solo para pruebas)
        const claveOk = esHash(guardada)
            ? await bcrypt.compare(String(clave), guardada)
            : String(clave) === guardada;
        if (!claveOk) {
            return res.status(401).json(invalido);
        }

        if (u.usr_activo === 0 || u.rol_activo === 0) {
            return res.status(403).json({ message: "usuario o rol inactivo" });
        }

        // menús del rol, ordenados, en forma de árbol
        const [filasMenu] = await conmysql.query(
            `select m.men_id, m.men_nombre, m.men_url, m.men_icono, m.men_padre, m.men_orden,
                    rm.rme_ver, rm.rme_crear, rm.rme_editar, rm.rme_eliminar
             from menus m
             left join roles_menus rm on rm.men_id = m.men_id and rm.rol_id = ?
             where m.men_activo = 1
             order by m.men_orden, m.men_id`,
            [u.rol_id]
        );

        // Generar JWT firmado
        const token = jwt.sign(
            {
                usr_id: u.usr_id,
                usr_usuario: u.usr_usuario,
                rol_id: u.rol_id,
                rol: u.rol_nombre
            },
            JWT_SECRET,
            { expiresIn: JWT_EXPIRES }
        );

        res.json({
            message: "bienvenido",
            token,
            usuario: {
                usr_id: u.usr_id,
                usr_usuario: u.usr_usuario,
                usr_nombre: u.usr_nombre,
                usr_correo: u.usr_correo,
                rol: u.rol_nombre
            },
            menus: armarMenu(filasMenu)
        });
    } catch (error) {
        console.error(error);
        const respuesta = { message: "error en el servidor" };
        if (process.env.NODE_ENV !== 'production') {
            respuesta.detalle = error.sqlMessage || error.message;
        }
        return res.status(500).json(respuesta);
    }
};

//listar los usuarios que pueden ingresar (GET /api/login)
// Nunca se devuelve usr_clave
export const getUsuarios = async (req, res) => {
    try {
        const [filas] = await conmysql.query(
            `select u.usr_id, u.rol_id, r.rol_nombre, u.usr_usuario, u.usr_nombre,
                    u.usr_telefono, u.usr_correo, u.usr_activo
             from usuarios u
             inner join roles r on r.rol_id = u.rol_id
             order by u.usr_id`
        );
        res.json({
            total: filas.length,
            data: filas
        });
    } catch (error) {
        console.error(error);
        const respuesta = { message: "error en el servidor" };
        if (process.env.NODE_ENV !== 'production') {
            respuesta.detalle = error.sqlMessage || error.message;
        }
        return res.status(500).json(respuesta);
    }
};