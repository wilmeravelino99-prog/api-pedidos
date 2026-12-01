import express from 'express';
import cors from 'cors';
console.log('>>> APP.JS NUEVO CARGADO');
//importar las rutas
import clientesRoutes from './routes/clientes.routes.js';
import productosRoutes from './routes/productos.routes.js';
import loginRoutes from './routes/login.router.js';
import pedidosRoutes from './routes/pedidos.router.js';

import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
//fin rutas

const app = express();

//permisos: CORS (antes de las rutas)
const origenesPermitidos = [
    'http://localhost:5173',   // Vite / React
    'http://localhost:4200',   // Angular
    'http://localhost:8100',   // Ionic
    'http://127.0.0.1:8100',   // Ionic (127.0.0.1)
    'http://127.0.0.1:5500'    // Live Server de VS Code
];

app.use(cors({
    origin: (origin, callback) => {
        if (!origin || origenesPermitidos.includes(origin)) {
            return callback(null, true);
        }
        return callback(new Error('Origen no permitido por CORS'), false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 86400
}));
const uploadsPath = path.resolve(__dirname, '../uploads');

console.log('Carpeta uploads expuesta:', __dirname, uploadsPath);
//app.use('/uploads', express.static(uploadsPath));
app.use('/uploads', express.static(path.join(process.cwd(), 'uploads')));
app.use(express.json());

//indicar las rutas
app.use('/api', clientesRoutes);
app.use('/api', productosRoutes);
app.use('/api', loginRoutes);
app.use('/api', pedidosRoutes);
app.use((req, resp, next) => {
    resp.status(404).json({ message: "endpoint not found" });
});

export default app;