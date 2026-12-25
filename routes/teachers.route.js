import {regTeacher, getAllTeachers, } from "../controllers/teachers.controller.js";
import express from "express";

const router = express.Router();
router.post("/reg-teacher", regTeacher);
router.get("/get-teachers", getAllTeachers);
export default router;