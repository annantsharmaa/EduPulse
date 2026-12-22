import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/error';
import { logger } from '../utils/logger';

export const errorHandler = (
  err: Error,
  req: Request,
  res: Response,
  next: NextFunction
) => {
  if (err instanceof AppError) {
    if(err.statusCode===503)res.setHeader('Retry-After','1');
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
    });
  }

  if (err instanceof SyntaxError && (err as any).status === 400) return res.status(400).json({success:false,message:'Malformed JSON'});
  if ((err as any).type === 'encoding.unsupported' || (err as any).type === 'charset.unsupported') return res.status(415).json({success:false,message:'Unsupported request encoding'});
  if ((err as any).type === 'request.aborted' || (err as any).type === 'request.size.invalid') return res.status(400).json({success:false,message:'Invalid request body'});
  if ((err as any).type === 'entity.too.large') return res.status(413).json({success:false,message:'Request too large'});
  if ((err as any).code === 'P2002') return res.status(409).json({success:false,message:'Record already exists'});
  if ((err as any).code === 'P2034') return res.status(409).json({success:false,message:'Concurrent update; please retry'});
  logger.error('Unhandled request error', {name:err.name});
  res.status(500).json({
    success: false,
    message: 'Internal server error',
  });
};
