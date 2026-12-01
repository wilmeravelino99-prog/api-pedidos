import { conmysql } from '../bd.js';

// campos editables de la tabla productos (PATCH)
const CAMPOS = ['prod_codigo', 'prod_nombre', 'prod_stock', 'prod_precio', 'prod_activo', 'prod_imagen'];

// valores por defecto al crear un producto sin enviar datos (POST)
const POR_DEFECTO = {
    prefijoNombre: 'Producto',
    stockMin: 10,
    stockMax: 100,
    precio: 15.50,
    activo: 1,
    imagen: null
};

// responde el error
const responderError = (res, error) => {
    console.error(error);
    if (error.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ message: "ya existe un producto con ese código" });
    }
    if (error.code === 'ER_ROW_IS_REFERENCED_2') {
        return res.status(409).json({ message: "no se puede eliminar: el producto está en pedidos" });
    }
    const respuesta = { message: "error en el servidor" };
    if (process.env.NODE_ENV !== 'production') {
        respuesta.detalle = error.sqlMessage || error.message;
    }
    return res.status(500).json(respuesta);
};

// busca un producto x id
const buscarProducto = async (id) => {
    const [result] = await conmysql.query('select * from productos where prod_id = ?', [id]);
    return result[0] ?? null;
};

// listar productos
export const getProductos = async (req, res) => {
    try {
        const [result] = await conmysql.query('select * from productos');
        res.json({
            total: result.length,
            data: result
        });
    } catch (error) {
        return responderError(res, error);
    }
};

// buscar producto x id
export const getProductoxId = async (req, res) => {
    try {
        const [result] = await conmysql.query('select * from productos where prod_id = ?', [req.params.id]);
        if (result.length <= 0) {
            return res.status(404).json({ message: "producto no encontrado" });
        }
        res.json(result[0]);
    } catch (error) {
        return responderError(res, error);
    }
};

// insertar producto (POST)
export const postProducto = async (req, res) => {
    try {
        const body = req.body ?? {};
        const prod_imagen = req.file ? `/uploads/${req.file.filename}` : POR_DEFECTO.imagen;

        console.log("Datos del producto:", req.body);
        console.log("Archivo de imagen:", req.file);

        // código automático: siguiente número disponible (0001, 0002, ...)
        let prod_codigo = body.prod_codigo;
        if (!prod_codigo) {
            const [[fila]] = await conmysql.query(
                'select coalesce(max(cast(prod_codigo as unsigned)), 0) + 1 as siguiente from productos'
            );
            prod_codigo = String(fila.siguiente).padStart(4, '0');
        }

        const prod_nombre = body.prod_nombre || `${POR_DEFECTO.prefijoNombre} ${prod_codigo}`;
        const prod_stock = body.prod_stock ??
            Math.floor(Math.random() * (POR_DEFECTO.stockMax - POR_DEFECTO.stockMin + 1)) + POR_DEFECTO.stockMin;
        const prod_precio = body.prod_precio ?? POR_DEFECTO.precio;
        const prod_activo = body.prod_activo ?? POR_DEFECTO.activo;

        const [result] = await conmysql.query(
            `insert into productos (prod_codigo, prod_nombre, prod_stock, prod_precio, prod_activo, prod_imagen)
             values (?, ?, ?, ?, ?, ?)`,
            [prod_codigo, prod_nombre, prod_stock, prod_precio, prod_activo, prod_imagen]
        );

        res.status(201).json({
            id: result.insertId,
            message: "producto creado correctamente",
            producto: {
                prod_id: result.insertId,
                prod_codigo,
                prod_nombre,
                prod_stock,
                prod_precio,
                prod_activo,
                prod_imagen
            }
        });
    } catch (error) {
        return responderError(res, error);
    }
};

// modificar producto (PUT)
export const putProducto = async (req, res) => {
    try {
        const { id } = req.params;
        const actual = await buscarProducto(id);
        if (!actual) {
            return res.status(404).json({ message: "producto no encontrado" });
        }

        const body = req.body ?? {};
        const prod_codigo = body.prod_codigo ?? actual.prod_codigo;
        const prod_nombre = body.prod_nombre ?? actual.prod_nombre;
        const prod_stock = body.prod_stock ?? actual.prod_stock;
        const prod_precio = body.prod_precio ?? actual.prod_precio;
        const prod_activo = body.prod_activo ?? actual.prod_activo;
        const prod_imagen = req.file ? `/uploads/${req.file.filename}` : (body.prod_imagen ?? actual.prod_imagen);

        await conmysql.query(
            `update productos set prod_codigo = ?, prod_nombre = ?, prod_stock = ?, prod_precio = ?,
             prod_activo = ?, prod_imagen = ? where prod_id = ?`,
            [prod_codigo, prod_nombre, prod_stock, prod_precio, prod_activo, prod_imagen, id]
        );

        res.json({
            message: "producto actualizado correctamente",
            producto: await buscarProducto(id)
        });
    } catch (error) {
        return responderError(res, error);
    }
};

// modificar producto parcialmente (PATCH)
export const patchProducto = async (req, res) => {
    try {
        const { id } = req.params;
        const actual = await buscarProducto(id);
        if (!actual) {
            return res.status(404).json({ message: "producto no encontrado" });
        }

        const body = req.body ?? {};
        const campos = Object.keys(body).filter(c => CAMPOS.includes(c));
        if (campos.length === 0) {
            return res.json({
                message: "no se enviaron cambios, el producto queda igual",
                producto: actual
            });
        }

        const set = campos.map(c => `${c} = ?`).join(', ');
        const valores = campos.map(c => body[c]);
        await conmysql.query(
            `update productos set ${set} where prod_id = ?`,
            [...valores, id]
        );

        res.json({
            message: "producto actualizado parcialmente",
            producto: await buscarProducto(id)
        });
    } catch (error) {
        return responderError(res, error);
    }
};

// eliminar producto (DELETE)
export const deleteProducto = async (req, res) => {
    try {
        const [result] = await conmysql.query('delete from productos where prod_id = ?', [req.params.id]);
        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "producto no encontrado" });
        }
        res.json({ message: "producto eliminado correctamente" });
    } catch (error) {
        return responderError(res, error);
    }
};