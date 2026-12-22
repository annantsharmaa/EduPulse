import { z } from 'zod';
const email = z.string().trim().toLowerCase().email().max(254);
export const password = z.string().min(12).refine(p => Buffer.byteLength(p, 'utf8') <= 72, 'Password exceeds bcrypt limit');
export const registerSchema = z.object({body:z.object({
  email, password, firstName:z.string().trim().min(1).max(80), lastName:z.string().trim().min(1).max(80),
  role:z.literal('STUDENT').default('STUDENT'), rollNumber:z.string().trim().toUpperCase().min(1).max(50),
  departmentId:z.string().min(1).max(100), semester:z.number().int().min(1).max(12),
  admissionYear:z.number().int().min(2000).max(new Date().getFullYear()+1),
  dob:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s => !isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s && new Date(s)<new Date(), 'Invalid birth date'),
}).strict()});
export const changePasswordSchema=z.object({body:z.object({currentPassword:z.string().min(1).refine(p=>Buffer.byteLength(p,'utf8')<=72),newPassword:password}).strict()});
export const loginSchema = z.object({body:z.object({email,password:z.string().min(1).refine(p=>Buffer.byteLength(p,'utf8')<=72,'Password exceeds bcrypt limit')}).strict()});
