import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createServer } from 'http';
import { config } from './config';
import { errorHandler } from './middleware/error-handler';
import { logger } from './utils/logger';
import { connectDB, prisma } from './config/database';
import { connectRedis, getRedis } from './config/redis';
import routes from './routes';

const app = express();
app.set('query parser', 'simple');
app.set('trust proxy',config.trustProxy);
app.disable('x-powered-by');

app.use(helmet());
app.use(cors({ origin: config.frontendUrl, credentials: true }));
app.use(express.json({ limit: '128kb' }));
app.use(express.urlencoded({ extended: false, limit: '128kb' }));

const limiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.maxRequests,
  standardHeaders: true, legacyHeaders: false,
  message: {success:false,message:'Too many requests'},
});
app.use('/api', limiter);
app.use('/api',(_req,res,next)=>{res.setHeader('Cache-Control','no-store');next();});

app.use('/api/v1', routes);

app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'OK', timestamp: new Date().toISOString(), uptime: process.uptime() });
});

app.get('/ready', async (_req,res) => {
  try { await Promise.all([prisma.$queryRaw`SELECT 1`,getRedis().ping()]); res.json({status:'ready'}); }
  catch { res.status(503).json({status:'unavailable'}); }
});

app.use((_req,res)=>res.status(404).json({success:false,message:'Route not found'}));
app.use(errorHandler);

const server = createServer(app);

const startServer = async () => {
  try {
    await connectDB();
    logger.info('✅ Database connected');
    await connectRedis();
    logger.info('✅ Redis connected');
    const PORT = config.port;
    server.listen(PORT, () => {
      logger.info(`🚀 Server running on port ${PORT}`);
    });
  } catch (error) {
    logger.error('Failed to start server', error);
    process.exit(1);
  }
};

if (require.main === module) {
  startServer();
  const shutdown=()=>server.close(async()=>{await Promise.allSettled([prisma.$disconnect(),getRedis().quit()]);process.exit(0);});
  process.on('SIGTERM',shutdown);
  process.on('SIGINT',shutdown);
}

export { app, server };
