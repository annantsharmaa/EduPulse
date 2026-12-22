import { Request, Response, NextFunction } from 'express';
import { ZodType } from 'zod';
export const validate = (schema: ZodType) => (req: Request, res: Response, next: NextFunction) => {
  const parsed = schema.safeParse({body: req.body, query: req.query, params: req.params});
  if (!parsed.success) return res.status(400).json({success:false,message:'Validation failed',errors:parsed.error.issues.map(i => ({path:i.path,message:i.message}))});
  const value=parsed.data as {body?:any,query?:any,params?:any};
  if (value.body !== undefined) req.body = value.body;
  if (value.query !== undefined) req.query = value.query;
  if (value.params !== undefined) req.params = value.params;
  next();
};
