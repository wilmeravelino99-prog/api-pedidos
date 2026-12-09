import express from 'express';
import cors from 'cors';
import clientesRoutes from './routes/clientes.routes.js';
import productosRoutes from './routes/productos.routes.js';
import loginRoutes from './routes/login.router.js';
import pedidosRoutes from './routes/pedidos.router.js';
import { carpetaUploads } from './middlewares/uploads.js';

const app = express();

app.use(cors({
    origin: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 86400
}));

// Imágenes: en Railway salen del Volume, en local de src/uploads
console.log('Carpeta uploads expuesta:', carpetaUploads);
app.use('/uploads', express.static(carpetaUploads));

app.use(express.json());

// Rutas
app.use('/api', clientesRoutes);
app.use('/api', productosRoutes);
app.use('/api', loginRoutes);
app.use('/api', pedidosRoutes);

app.use((req, resp, next) => {
    resp.status(404).json({ message: "endpoint not found" });
});

export default app;