import { conmysql } from '../bd.js';

const CONTROLAR_STOCK = false;

const ESTADOS = ['PENDIENTE', 'APROBADO', 'ENTREGADO', 'CANCELADO'];
const ESTADO_INICIAL = 'PENDIENTE';

const aleatorio = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const redondear = (n) => Math.round(n * 100) / 100;

// error con código HTTP, para cortar el flujo y responder un mensaje claro
class ErrorNegocio extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

const responderError = (res, error) => {
    if (error instanceof ErrorNegocio) {
        return res.status(error.status).json({ message: error.message });
    }
    console.error(error);
    if (error.code === 'ER_NO_REFERENCED_ROW_2') {
        return res.status(400).json({ message: "el cliente, usuario o producto indicado no existe" });
    }
    const respuesta = { message: "error en el servidor" };
    if (process.env.NODE_ENV !== 'production') {
        respuesta.detalle = error.sqlMessage || error.message;
    }
    return res.status(500).json(respuesta);
};

// conexión para la transacción (funciona con pool o con conexión simple)
const obtenerConexion = async () =>
    typeof conmysql.getConnection === 'function' ? await conmysql.getConnection() : conmysql;
const liberar = (c) => {
    if (c && c !== conmysql && typeof c.release === 'function') c.release();
};

// cabecera del pedido + nombre del cliente y del usuario + totales
const SELECT_PEDIDO = `
    select p.ped_id, p.ped_numero, p.cli_id, c.cli_nombre, p.usr_id, u.usr_nombre,
           p.ped_fecha, p.ped_estado, p.ped_observacion, p.ped_fecha_actualizacion,
           (select coalesce(sum(d.det_cantidad), 0) from pedidos_detalle d
             where d.ped_id = p.ped_id) as unidades,
           (select coalesce(sum(d.det_subtotal), 0) from pedidos_detalle d
             where d.ped_id = p.ped_id) as total
    from pedidos p
    left join clientes c on c.cli_id = p.cli_id
    left join usuarios u on u.usr_id = p.usr_id`;

const formatear = (f) => ({ ...f, unidades: Number(f.unidades), total: Number(f.total) });

// pedido completo con su detalle (null si no existe)
const obtenerPedido = async (id) => {
    const [filas] = await conmysql.query(`${SELECT_PEDIDO} where p.ped_id = ?`, [id]);
    if (filas.length === 0) return null;
    const [detalle] = await conmysql.query(
        `select d.det_id, d.prod_id, pr.prod_codigo, pr.prod_nombre,
                d.det_cantidad, d.det_precio, d.det_subtotal
         from pedidos_detalle d
         left join productos pr on pr.prod_id = d.prod_id
         where d.ped_id = ?
         order by d.det_id`,
        [id]
    );
    return {
        ...formatear(filas[0]),
        detalle: detalle.map(d => ({
            ...d,
            det_precio: Number(d.det_precio),
            det_subtotal: Number(d.det_subtotal)
        }))
    };
};

// valida el detalle enviado y junta las líneas repetidas del mismo producto
const normalizarDetalle = (detalle) => {
    const porProducto = new Map();
    detalle.forEach((it, i) => {
        const prod_id = Number(it?.prod_id);
        const cantidad = Number(it?.det_cantidad ?? 1);
        if (!Number.isInteger(prod_id) || prod_id <= 0) {
            throw new ErrorNegocio(400, `detalle[${i}]: prod_id inválido`);
        }
        if (!Number.isInteger(cantidad) || cantidad <= 0) {
            throw new ErrorNegocio(400, `detalle[${i}]: det_cantidad debe ser un entero mayor a 0`);
        }
        porProducto.set(prod_id, (porProducto.get(prod_id) ?? 0) + cantidad);
    });
    return [...porProducto].map(([prod_id, cantidad]) => ({ prod_id, cantidad }));
};

//listar pedidos (GET)  filtros opcionales: ?estado=PENDIENTE&cli_id=2
export const getPedidos = async (req, res) => {
    try {
        const { estado, cli_id } = req.query;
        const condiciones = [];
        const valores = [];
        if (estado) {
            condiciones.push('p.ped_estado = ?');
            valores.push(String(estado).toUpperCase());
        }
        if (cli_id) {
            condiciones.push('p.cli_id = ?');
            valores.push(cli_id);
        }
        const where = condiciones.length ? ` where ${condiciones.join(' and ')}` : '';
        const [filas] = await conmysql.query(`${SELECT_PEDIDO}${where} order by p.ped_id desc`, valores);
        res.json({
            total: filas.length,
            data: filas.map(formatear)
        });
    } catch (error) {
        return responderError(res, error);
    }
};

//buscar pedido x id, con su detalle (GET)
export const getPedidoxId = async (req, res) => {
    try {
        const pedido = await obtenerPedido(req.params.id);
        if (!pedido) {
            return res.status(404).json({ message: "pedido no encontrado" });
        }
        res.json(pedido);
    } catch (error) {
        return responderError(res, error);
    }
};

//insertar pedido con su detalle (POST)
// Si no se envía cli_id o detalle, se completan solos con datos existentes
export const postPedido = async (req, res) => {
    const body = req.body ?? {};
    let conexion;
    try {
        if (body.detalle !== undefined && !Array.isArray(body.detalle)) {
            throw new ErrorNegocio(400, "detalle debe ser un arreglo: [{ prod_id, det_cantidad }]");
        }
        const ped_estado = String(body.ped_estado ?? ESTADO_INICIAL).toUpperCase();
        if (!ESTADOS.includes(ped_estado)) {
            throw new ErrorNegocio(400, `ped_estado debe ser uno de: ${ESTADOS.join(', ')}`);
        }

        conexion = await obtenerConexion();
        await conexion.beginTransaction();

        // cliente (si no se envía, se elige uno existente al azar)
        let cli_id = body.cli_id;
        if (cli_id) {
            const [c] = await conexion.query('select cli_id from clientes where cli_id = ?', [cli_id]);
            if (c.length === 0) throw new ErrorNegocio(400, "el cliente no existe");
        } else {
            const [c] = await conexion.query('select cli_id from clientes order by rand() limit 1');
            if (c.length === 0) throw new ErrorNegocio(400, "no hay clientes registrados");
            cli_id = c[0].cli_id;
        }

        // usuario que registra: el del token, el del body o el primer usuario
        let usr_id = req.usuario?.usr_id ?? body.usr_id;
        if (!usr_id) {
            const [u] = await conexion.query('select usr_id from usuarios order by usr_id limit 1');
            usr_id = u[0]?.usr_id ?? null;
        }

        // detalle (si no se envía, 1 a 3 productos activos con cantidades al azar)
        let items;
        if (Array.isArray(body.detalle) && body.detalle.length > 0) {
            items = normalizarDetalle(body.detalle);
        } else {
            const [prods] = await conexion.query(
                'select prod_id from productos where prod_activo = 1 order by rand() limit ?',
                [aleatorio(1, 3)]
            );
            if (prods.length === 0) throw new ErrorNegocio(400, "no hay productos activos para el pedido");
            items = prods.map(p => ({ prod_id: p.prod_id, cantidad: aleatorio(1, 5) }));
        }

        // precio y subtotal de cada línea, tomados del producto
        const lineas = [];
        for (const it of items) {
            const [pr] = await conexion.query(
                `select prod_id, prod_nombre, prod_precio, prod_stock, prod_activo
                 from productos where prod_id = ?${CONTROLAR_STOCK ? ' for update' : ''}`,
                [it.prod_id]
            );
            if (pr.length === 0) throw new ErrorNegocio(400, `el producto ${it.prod_id} no existe`);
            const prod = pr[0];
            if (!prod.prod_activo) {
                throw new ErrorNegocio(400, `el producto "${prod.prod_nombre}" está inactivo`);
            }
            if (CONTROLAR_STOCK && prod.prod_stock < it.cantidad) {
                throw new ErrorNegocio(400,
                    `stock insuficiente de "${prod.prod_nombre}" (disponible: ${prod.prod_stock})`);
            }
            const precio = Number(prod.prod_precio);
            lineas.push({
                prod_id: it.prod_id,
                cantidad: it.cantidad,
                precio,
                subtotal: redondear(precio * it.cantidad)
            });
        }

        // número de pedido: PED-AÑO-0001, PED-AÑO-0002, ...
        const anio = new Date().getFullYear();
        const [[fila]] = await conexion.query(
            `select coalesce(max(cast(substring(ped_numero, 10) as unsigned)), 0) + 1 as siguiente
             from pedidos where ped_numero like ?`,
            [`PED-${anio}-%`]
        );
        const ped_numero = `PED-${anio}-${String(fila.siguiente).padStart(4, '0')}`;

        const [result] = await conexion.query(
            `insert into pedidos (ped_numero, cli_id, usr_id, ped_fecha, ped_estado,
                                  ped_observacion, ped_fecha_actualizacion)
             values (?, ?, ?, now(), ?, ?, now())`,
            [ped_numero, cli_id, usr_id, ped_estado, body.ped_observacion ?? null]
        );
        const ped_id = result.insertId;

        for (const l of lineas) {
            await conexion.query(
                `insert into pedidos_detalle (ped_id, prod_id, det_cantidad, det_precio, det_subtotal)
                 values (?, ?, ?, ?, ?)`,
                [ped_id, l.prod_id, l.cantidad, l.precio, l.subtotal]
            );
            if (CONTROLAR_STOCK) {
                await conexion.query(
                    'update productos set prod_stock = prod_stock - ? where prod_id = ?',
                    [l.cantidad, l.prod_id]
                );
            }
        }

        await conexion.commit();
        res.status(201).json({
            message: "pedido creado correctamente",
            pedido: await obtenerPedido(ped_id)
        });
    } catch (error) {
        if (conexion) await conexion.rollback().catch(() => {});
        return responderError(res, error);
    } finally {
        liberar(conexion);
    }
};

// PUT y PATCH: cambian la cabecera (cliente, estado, observación).
// Lo que no se envía queda como está; sin campos no hay error.
const modificar = (mensaje) => async (req, res) => {
    try {
        const { id } = req.params;
        const actual = await obtenerPedido(id);
        if (!actual) {
            return res.status(404).json({ message: "pedido no encontrado" });
        }

        const body = req.body ?? {};
        const cambios = {};
        if (body.cli_id !== undefined) {
            const [c] = await conmysql.query('select cli_id from clientes where cli_id = ?', [body.cli_id]);
            if (c.length === 0) throw new ErrorNegocio(400, "el cliente no existe");
            cambios.cli_id = body.cli_id;
        }
        if (body.ped_estado !== undefined) {
            const estado = String(body.ped_estado).toUpperCase();
            if (!ESTADOS.includes(estado)) {
                throw new ErrorNegocio(400, `ped_estado debe ser uno de: ${ESTADOS.join(', ')}`);
            }
            cambios.ped_estado = estado;
        }
        if (body.ped_observacion !== undefined) {
            cambios.ped_observacion = body.ped_observacion;
        }

        const campos = Object.keys(cambios);
        if (campos.length === 0) {
            return res.json({ message: "no se enviaron cambios, el pedido queda igual", pedido: actual });
        }

        const set = campos.map(c => `${c} = ?`).join(', ');
        await conmysql.query(
            `update pedidos set ${set}, ped_fecha_actualizacion = now() where ped_id = ?`,
            [...campos.map(c => cambios[c]), id]
        );
        res.json({ message: mensaje, pedido: await obtenerPedido(id) });
    } catch (error) {
        return responderError(res, error);
    }
};

//modificar pedido (PUT)
export const putPedido = modificar("pedido actualizado correctamente");

//modificar pedido parcialmente (PATCH)
export const patchPedido = modificar("pedido actualizado parcialmente");

//eliminar pedido y su detalle (DELETE)
export const deletePedido = async (req, res) => {
    let conexion;
    try {
        conexion = await obtenerConexion();
        await conexion.beginTransaction();

        const [ped] = await conexion.query(
            'select ped_id, ped_estado from pedidos where ped_id = ?',
            [req.params.id]
        );
        if (ped.length === 0) throw new ErrorNegocio(404, "pedido no encontrado");

        // si se controla el stock, se devuelve lo descontado (salvo en pedidos ya entregados)
        if (CONTROLAR_STOCK && ped[0].ped_estado !== 'ENTREGADO') {
            const [lineas] = await conexion.query(
                'select prod_id, det_cantidad from pedidos_detalle where ped_id = ?',
                [req.params.id]
            );
            for (const l of lineas) {
                await conexion.query(
                    'update productos set prod_stock = prod_stock + ? where prod_id = ?',
                    [l.det_cantidad, l.prod_id]
                );
            }
        }

        await conexion.query('delete from pedidos_detalle where ped_id = ?', [req.params.id]);
        await conexion.query('delete from pedidos where ped_id = ?', [req.params.id]);
        await conexion.commit();
        res.json({ message: "pedido eliminado correctamente" });
    } catch (error) {
        if (conexion) await conexion.rollback().catch(() => {});
        return responderError(res, error);
    } finally {
        liberar(conexion);
    }
};