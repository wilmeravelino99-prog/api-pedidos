import { Router } from "express";
import {
    getPedidos,
    getPedidoxId,
    postPedido,
    putPedido,
    patchPedido,
    deletePedido
} from "../controladores/pedidosctrl.js";
import { verificarToken } from "../controladores/loginCtrl.js";

const router = Router();

router.use('/pedidos', verificarToken);
router.get('/pedidos', getPedidos);
router.get('/pedidos/:id', getPedidoxId);
router.post('/pedidos', postPedido);
router.put('/pedidos/:id', putPedido);
router.patch('/pedidos/:id', patchPedido);
router.delete('/pedidos/:id', deletePedido);

export default router;