import { Router } from 'express';
import { StudentController } from '../controllers/student.controller';
import { authenticate } from '../middleware/auth.middleware';
const router=Router(),controller=new StudentController();
router.get('/',authenticate,controller.getStudents);
router.get('/:id',authenticate,controller.getStudentById);
export default router;
