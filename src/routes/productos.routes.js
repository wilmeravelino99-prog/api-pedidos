import { Router } from 'express';
import upload from '../middlewares/uploads.js';
import {
  getProductos,
  getProductoxId,
  postProducto,
  putProducto,
  patchProducto,
  deleteProducto
} from '../controladores/productos.Ctrl.js';
import { verificarToken } from "../controladores/loginCtrl.js";

const router = Router();

router.use('/productos', verificarToken);   // <-- esta línea es la que faltaba
router.get('/productos', getProductos);
router.get('/productos/:id', getProductoxId);
router.post('/productos', upload.single('prod_imagen'), postProducto);
router.put('/productos/:id', upload.single('prod_imagen'), putProducto);
router.patch('/productos/:id', patchProducto);
router.delete('/productos/:id', deleteProducto);

export default router;