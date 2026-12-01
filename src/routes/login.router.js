import { Router } from "express";
import { login, getUsuarios } from "../controladores/loginCtrl.js";
import { verificarToken } from "../controladores/loginCtrl.js";
const router = Router();

router.get('/login', getUsuarios);   // ver los usuarios
router.post('/login', login);       // iniciar sesión

export default router;