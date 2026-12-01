import { Router } from "express";
import {
    getClientes,
    getClientexId,
    postCliente,
    putCliente,
    patchCliente,
    deleteCliente
} from "../controladores/clientesCtrl.js";
import { verificarToken } from "../controladores/loginCtrl.js";

const router = Router();

router.use('/clientes', verificarToken);
router.get('/clientes', getClientes);
router.get('/clientes/:id', getClientexId);
router.post('/clientes', postCliente);
router.put('/clientes/:id', putCliente);
router.patch('/clientes/:id', patchCliente);
router.delete('/clientes/:id', deleteCliente);

export default router;