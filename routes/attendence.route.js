import { createAttendance, getAllAttendance } from "../controllers/attendence.controller.js";
import express from "express";

const router = express.Router();
router.post("/attendence", createAttendance);
router.get("/get-attendence", getAllAttendance);

export default router;